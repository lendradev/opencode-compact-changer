import { describe, expect, test } from "bun:test"
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { parseCustom, compactChangerTui } from "../src/tui.ts"
import { compactChanger } from "../src/server.ts"
import { parseMemory, readMemory, rememberChoice, resolveSize, latestSize } from "../src/memory.ts"
import { readDeclaredModels, writeModelLimits, clearBuffer } from "../src/settings.ts"
import { ceilingForWindow, inputWindow, windowForCeiling } from "../src/limits.ts"
import { limitsFor } from "../src/apply.ts"

function tempFile(name: string): string {
  return path.join(mkdtempSync(path.join(tmpdir(), "compact-changer-")), name)
}

const CONFIG = {
  model: "devcode/claude-opus-5-5",
  providers: {
    devcode: {
      models: {
        "claude-opus-5-5": { limit: { context: 1_000_000, output: 128_000 } },
        "claude-haiku-4-5": { limit: { context: 200_000, output: 64_000 } },
      },
    },
  },
}

describe("parseCustom", () => {
  test("reads a token count", () => {
    expect(parseCustom("750000")).toBe(750_000)
    expect(parseCustom(" 750 000 ")).toBe(750_000)
    expect(parseCustom("1,000,000")).toBe(1_000_000)
  })

  test("rejects what is not a token count", () => {
    expect(parseCustom("0")).toBeUndefined()
    expect(parseCustom("-5")).toBeUndefined()
    expect(parseCustom("abc")).toBeUndefined()
    expect(parseCustom("")).toBeUndefined()
  })
})

describe("memory", () => {
  test("a session's own choice wins over the fallback", () => {
    const memory = parseMemory({ sessions: { ses_a: { size: 500_000, at: 1 } }, fallback: 300_000 })
    expect(resolveSize(memory, "ses_a")).toBe(500_000)
    expect(resolveSize(memory, "ses_b")).toBe(300_000)
  })

  test("the newest choice becomes the fallback for the sessions after it", () => {
    const memory = rememberChoice(parseMemory({}), "ses_a", 500_000)
    expect(memory.fallback).toBe(500_000)
    const later = rememberChoice(memory, "ses_b", 700_000)
    expect(later.fallback).toBe(700_000)
    expect(later.sessions.ses_a.size).toBe(500_000)
  })

  test("the latest choice is the one the newest session remembers", () => {
    const memory = parseMemory({ sessions: { a: { size: 100_000, at: 5 }, b: { size: 400_000, at: 9 } } })
    expect(latestSize(memory)).toBe(400_000)
  })

  test("a store that holds something else reads as no memory", () => {
    expect(parseMemory(undefined).sessions).toEqual({})
    expect(parseMemory("nonsense").sessions).toEqual({})
    expect(parseMemory({ sessions: { a: { size: {}, at: 1 } } }).sessions).toEqual({})
  })

  test("memory survives a round trip through the file", () => {
    const file = tempFile("memory.json")
    writeFileSync(file, JSON.stringify({ sessions: { ses_a: { size: 500_000, at: 7 } }, fallback: 500_000 }))
    expect(readMemory(file).sessions.ses_a.size).toBe(500_000)
  })
})

describe("tui registration", () => {
  test("the command is reachable from every keymap mode", async () => {
    let layer: any
    await compactChangerTui.setup({ keymap: { layer: (factory: any) => (layer = factory()) } } as any)
    // The prompt's autocomplete popup runs in its own mode, so a layer left on
    // the default mode never shows the slash command.
    expect(layer.mode).toBe("global")
    expect(layer.commands).toHaveLength(1)
    expect(layer.commands[0].slash.name).toBe("compact-size")
    expect(layer.commands[0].slash.aliases).toContain("change-compact")
  })
})

describe("server registration", () => {
  test("setup returns without waiting for the event stream", async () => {
    let subscribed = false
    const ctx = {
      event: {
        subscribe() {
          subscribed = true
          return (async function* () {
            // A stream that never yields, like a session with no activity.
          })()
        },
      },
    }
    await compactChanger.setup(ctx as any)
    expect(subscribed).toBe(true)
  })
})

describe("settings", () => {
  test("the declared models are read with their windows", () => {
    const file = tempFile("opencode.json")
    writeFileSync(file, JSON.stringify(CONFIG))
    const models = readDeclaredModels(file)
    expect(models.map((model) => model.key)).toEqual(["devcode/claude-opus-5-5", "devcode/claude-haiku-4-5"])
    expect(models[0].limit.context).toBe(1_000_000)
  })

  test("a window survives a round trip through the config file", () => {
    const file = tempFile("opencode.json")
    writeFileSync(file, JSON.stringify(CONFIG))
    writeModelLimits({ "devcode/claude-opus-5-5": { context: 588_235, output: 128_000 } }, file)
    const written = JSON.parse(readFileSync(file, "utf8"))
    expect(written.providers.devcode.models["claude-opus-5-5"].limit.context).toBe(588_235)
    // The other model keeps its own window.
    expect(written.providers.devcode.models["claude-haiku-4-5"].limit.context).toBe(200_000)
    expect(written.model).toBe("devcode/claude-opus-5-5")
  })

  test("the global buffer is removed, so it cannot override the windows", () => {
    const file = tempFile("opencode.json")
    writeFileSync(file, JSON.stringify({ ...CONFIG, compaction: { buffer: "50%", auto: true } }))
    clearBuffer(file)
    const written = JSON.parse(readFileSync(file, "utf8"))
    expect(written.compaction.buffer).toBeUndefined()
    expect(written.compaction.auto).toBe(true)
  })
})

describe("limits", () => {
  test("the window that lands the compaction point on the size", () => {
    const window = windowForCeiling(500_000)
    expect(ceilingForWindow(window)).toBe(500_000)
  })

  test("the window a model may use is the smaller of its two limits", () => {
    expect(inputWindow({ context: 200_000 })).toBe(200_000)
    expect(inputWindow({ context: 200_000, input: 150_000 })).toBe(150_000)
    expect(inputWindow({})).toBe(0)
  })

  test("a model with a window below the size keeps its own window", () => {
    const file = tempFile("opencode.json")
    writeFileSync(file, JSON.stringify(CONFIG))
    const limits = limitsFor(500_000, file)
    // The big model gets the window that lands on the size.
    expect(limits["devcode/claude-opus-5-5"].context).toBe(windowForCeiling(500_000))
    // The small model keeps its own window, so OpenCode's own point stands.
    expect(limits["devcode/claude-haiku-4-5"].context).toBe(200_000)
  })
})
