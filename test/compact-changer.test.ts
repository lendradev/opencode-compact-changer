import { describe, expect, test } from "bun:test"
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { parseCustom, compactChangerTui } from "../src/tui.ts"
import { compactChanger } from "../src/server.ts"
import { parseMemory, readMemory, rememberChoice, resolveBuffer, latestBuffer } from "../src/memory.ts"
import { readCompaction, writeCompaction, clearBuffer } from "../src/settings.ts"

function tempFile(name: string): string {
  return path.join(mkdtempSync(path.join(tmpdir(), "compact-changer-")), name)
}

describe("parseCustom", () => {
  test("reads a percentage", () => {
    expect(parseCustom("35%")).toBe("35%")
    expect(parseCustom("  35 % ")).toBe("35%")
    expect(parseCustom("2.5%")).toBe("2.5%")
  })

  test("reads a token count", () => {
    expect(parseCustom("90000")).toBe(90_000)
    expect(parseCustom("90,000")).toBe(90_000)
  })

  test("rejects what OpenCode cannot use", () => {
    expect(parseCustom("0%")).toBeUndefined()
    expect(parseCustom("100%")).toBeUndefined()
    expect(parseCustom("120%")).toBeUndefined()
    expect(parseCustom("abc")).toBeUndefined()
    expect(parseCustom("")).toBeUndefined()
  })
})

describe("memory", () => {
  test("a session's own choice wins over the fallback", () => {
    const memory = parseMemory({ sessions: { ses_a: { buffer: "10%", at: 1 } }, fallback: "30%" })
    expect(resolveBuffer(memory, "ses_a")).toBe("10%")
    expect(resolveBuffer(memory, "ses_b")).toBe("30%")
  })

  test("the newest choice becomes the fallback for the sessions after it", () => {
    const memory = rememberChoice(parseMemory({}), "ses_a", "25%")
    expect(memory.fallback).toBe("25%")
    const later = rememberChoice(memory, "ses_b", "35%")
    expect(later.fallback).toBe("35%")
    expect(later.sessions.ses_a.buffer).toBe("25%")
  })

  test("the latest choice is the one the newest session remembers", () => {
    const memory = parseMemory({ sessions: { a: { buffer: "10%", at: 5 }, b: { buffer: "40%", at: 9 } } })
    expect(latestBuffer(memory)).toBe("40%")
  })

  test("a store that holds something else reads as no memory", () => {
    expect(parseMemory(undefined).sessions).toEqual({})
    expect(parseMemory("nonsense").sessions).toEqual({})
    expect(parseMemory({ sessions: { a: { buffer: {}, at: 1 } } }).sessions).toEqual({})
  })

  test("memory survives a round trip through the file", () => {
    const file = tempFile("memory.json")
    writeFileSync(file, JSON.stringify({ sessions: { ses_a: { buffer: "15%", at: 7 } }, fallback: "15%" }))
    expect(readMemory(file).sessions.ses_a.buffer).toBe("15%")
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
  test("the compaction settings survive a round trip through the config file", () => {
    const file = tempFile("opencode.json")
    writeFileSync(file, JSON.stringify({ model: "devcode/claude-opus-5-5", compaction: { buffer: "20%" } }))
    expect(readCompaction(file).buffer).toBe("20%")

    writeCompaction({ buffer: "35%" }, file)
    expect(readCompaction(file).buffer).toBe("35%")
    const written = JSON.parse(readFileSync(file, "utf8"))
    expect(written.model).toBe("devcode/claude-opus-5-5")
  })

  test("a token count is kept as a token count", () => {
    const file = tempFile("opencode.json")
    writeFileSync(file, "{}")
    writeCompaction({ buffer: 90_000 }, file)
    expect(readCompaction(file).buffer).toBe(90_000)
  })

  test("the other compaction settings are left alone", () => {
    const file = tempFile("opencode.json")
    writeFileSync(file, JSON.stringify({ compaction: { auto: false, background: true, buffer: "20%" } }))
    writeCompaction({ buffer: "40%" }, file)
    const compaction = JSON.parse(readFileSync(file, "utf8")).compaction
    expect(compaction.auto).toBe(false)
    expect(compaction.background).toBe(true)
  })

  test("clearing the buffer leaves OpenCode's own default in place", () => {
    const file = tempFile("opencode.json")
    writeFileSync(file, JSON.stringify({ compaction: { buffer: "20%" } }))
    clearBuffer(file)
    expect(readCompaction(file).buffer).toBeUndefined()
  })
})
