import { describe, expect, test } from "bun:test"
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { parseCustom, compactChangerTui } from "../src/tui.ts"
import { compactChanger } from "../src/server.ts"
import { parseMemory, readMemory, rememberChoice, resolveSize, latestSize } from "../src/memory.ts"
import { readDeclaredModels, writeModelLimits, clearBuffer, clearModelContexts } from "../src/settings.ts"
import { applySize, limitsFor, resetSize, sizeInForce } from "../src/apply.ts"
import { isExcluded, readOptions } from "../src/options.ts"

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
        classifier: { limit: { context: 200_000, output: 64_000 } },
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
    await compactChangerTui.setup({ keymap: { layer: (factory: any) => (layer = factory()) }, options: {} } as any)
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
      options: {},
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
    expect(models.map((model) => model.key)).toEqual([
      "devcode/claude-opus-5-5",
      "devcode/claude-haiku-4-5",
      "devcode/classifier",
    ])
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

  test("the window is removed and the rest of the settings stay", () => {
    const file = tempFile("opencode.json")
    writeFileSync(file, JSON.stringify(CONFIG))
    clearModelContexts(file)
    const written = JSON.parse(readFileSync(file, "utf8"))
    expect(written.providers.devcode.models["claude-opus-5-5"].limit.context).toBeUndefined()
    expect(written.providers.devcode.models["claude-opus-5-5"].limit.output).toBe(128_000)
  })
})

describe("options", () => {
  test("the excluded models are read as provider/model names", () => {
    const options = readOptions({ exclude: ["devcode/classifier", "  ", 42] })
    expect(options.exclude).toEqual(["devcode/classifier"])
    expect(isExcluded("devcode/classifier", options.exclude)).toBe(true)
    expect(isExcluded("devcode/claude-opus-5-5", options.exclude)).toBe(false)
  })

  test("options that hold something else exclude nothing", () => {
    expect(readOptions(undefined).exclude).toEqual([])
    expect(readOptions({ exclude: "devcode/classifier" }).exclude).toEqual([])
  })
})

describe("apply", () => {
  test("the picked size is written as the window, as it is", () => {
    const file = tempFile("opencode.json")
    writeFileSync(file, JSON.stringify(CONFIG))
    applySize(1_000_000, file)
    const written = JSON.parse(readFileSync(file, "utf8"))
    expect(written.providers.devcode.models["claude-opus-5-5"].limit.context).toBe(1_000_000)
    expect(written.providers.devcode.models["claude-haiku-4-5"].limit.context).toBe(1_000_000)
  })

  test("a size above the window in force is written, not refused", () => {
    const file = tempFile("opencode.json")
    writeFileSync(file, JSON.stringify(CONFIG))
    // The window in force is already 600,000 from an earlier pick.
    applySize(600_000, file)
    applySize(1_000_000, file)
    expect(sizeInForce(file)).toBe(1_000_000)
    // And a smaller size is written too.
    applySize(300_000, file)
    expect(sizeInForce(file)).toBe(300_000)
  })

  test("an excluded model keeps the window it has", () => {
    const file = tempFile("opencode.json")
    writeFileSync(file, JSON.stringify(CONFIG))
    applySize(1_000_000, file, ["devcode/classifier"])
    const written = JSON.parse(readFileSync(file, "utf8"))
    expect(written.providers.devcode.models["claude-opus-5-5"].limit.context).toBe(1_000_000)
    expect(written.providers.devcode.models.classifier.limit.context).toBe(200_000)
  })

  test("the limits that are written carry the size for every model", () => {
    const file = tempFile("opencode.json")
    writeFileSync(file, JSON.stringify(CONFIG))
    const limits = limitsFor(750_000, file)
    expect(limits["devcode/claude-opus-5-5"].context).toBe(750_000)
    expect(limits["devcode/claude-opus-5-5"].output).toBe(128_000)
  })

  test("a reset puts OpenCode's own windows back", () => {
    const file = tempFile("opencode.json")
    writeFileSync(file, JSON.stringify(CONFIG))
    applySize(1_000_000, file)
    resetSize(file)
    const written = JSON.parse(readFileSync(file, "utf8"))
    expect(written.providers.devcode.models["claude-opus-5-5"].limit.context).toBeUndefined()
    expect(written.providers.devcode.models["claude-opus-5-5"].limit.output).toBe(128_000)
  })
})
