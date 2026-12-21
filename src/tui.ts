/**
 * The compaction size changer: the TUI half.
 *
 * One command, `/compact-size`, opens a picker that sets the compaction
 * buffer. The buffer is OpenCode's own `compaction.buffer`, so it applies to
 * every model: a share of the model's window ("20%" compacts at 80% full) or
 * an absolute token count. The choice is also remembered for the session and
 * for the sessions after it.
 */
import type { Plugin } from "@opencode/plugin/tui"
import { applyBuffer, bufferInForce, clearBuffer } from "./apply.ts"
import { describeBuffer, type Buffer, type Percent } from "./settings.ts"
import { latestBuffer, readMemory, rememberChoice, writeMemory } from "./memory.ts"

/** The shares OpenCode accepts, from "1%" up to but not including "100%". */
const PERCENT_PRESETS: readonly Percent[] = ["10%", "15%", "20%", "25%", "30%", "40%", "50%"]

/** The token counts offered for the models whose window is known in tokens. */
const TOKEN_PRESETS: readonly number[] = [32_000, 64_000, 100_000, 128_000, 160_000, 200_000]

type Choice =
  | { readonly kind: "percent"; readonly value: Buffer }
  | { readonly kind: "tokens"; readonly value: number }
  | { readonly kind: "custom" }
  | { readonly kind: "reset" }

export const compactChangerTui = {
  id: "compact-changer",
  async setup(ctx: Plugin.Context) {
    ctx.keymap.layer(() => ({
      // The prompt's autocomplete popup runs in its own keymap mode, so a layer
      // left on the default mode is unreachable while the user types the slash
      // command. A global layer is reachable from every mode.
      mode: "global",
      commands: [
        {
          id: "compact-changer.size",
          title: "Compact size",
          description: "Set when the conversation is compacted",
          group: "compact-changer",
          slash: { name: "compact-size", aliases: ["change-compact"] },
          palette: true,
          bind: false,
          run: () => {
            void open(ctx)
          },
        },
      ],
    }))
  },
}

export default compactChangerTui

/** The session the TUI is showing, when it is showing one. */
function currentSessionID(ctx: Plugin.Context): string | undefined {
  const route = ctx.ui.router.current()
  return route.type === "session" ? route.sessionID : undefined
}

async function open(ctx: Plugin.Context) {
  const sessionID = currentSessionID(ctx)
  const inForce = bufferInForce()
  const choice = await ctx.ui.dialog.select<Choice>({
    title: "Compact size",
    placeholder: "How much room to keep free below the model's window",
    options: [
      ...PERCENT_PRESETS.map((value) => ({
        title: value,
        value: { kind: "percent", value } as Choice,
        description: describe(value),
      })),
      ...TOKEN_PRESETS.map((value) => ({
        title: `${value.toLocaleString()} tokens`,
        value: { kind: "tokens", value } as Choice,
        description: describe(value),
      })),
      {
        title: "Custom value…",
        value: { kind: "custom" } as Choice,
        description: 'Type a percentage such as "35%" or a token count such as "90000"',
      },
      {
        title: "Reset to OpenCode's default",
        value: { kind: "reset" } as Choice,
        description: "Remove the buffer and let OpenCode pick",
      },
    ],
  })
  if (!choice) return

  let buffer: Buffer | undefined
  if (choice.kind === "percent") buffer = choice.value
  else if (choice.kind === "tokens") buffer = choice.value
  else if (choice.kind === "custom") {
    const typed = await ctx.ui.dialog.prompt({
      title: "Compact size",
      description: 'A percentage such as "35%" or a token count such as "90000"',
      placeholder: "35%",
      value: typeof inForce === "string" ? inForce : inForce !== undefined ? String(inForce) : "20%",
    })
    if (!typed) return
    buffer = parseCustom(typed)
    if (buffer === undefined) {
      ctx.ui.toast.show({
        title: "Compact size",
        message: `"${typed}" is not a percentage or a token count`,
        variant: "error",
      })
      return
    }
  } else {
    resetBuffer(ctx, sessionID)
    return
  }

  applyBuffer(buffer)
  const memory = rememberChoice(readMemory(), sessionID, buffer)
  writeMemory(memory)
  ctx.ui.toast.show({
    title: "Compact size",
    message: `${describeBuffer(buffer)} is now in force for every model`,
    variant: "success",
  })
}

/** Puts OpenCode's own default back in force and forgets the choice. */
function resetBuffer(ctx: Plugin.Context, sessionID: string | undefined) {
  const memory = readMemory()
  const sessions = { ...memory.sessions }
  if (sessionID) delete sessions[sessionID]
  const remaining = latestBuffer({ sessions })
  writeMemory({ sessions, ...(remaining !== undefined ? { fallback: remaining } : {}) })
  if (remaining !== undefined) applyBuffer(remaining)
  else clearBuffer()
  ctx.ui.toast.show({ title: "Compact size", message: "OpenCode's default is back in force", variant: "success" })
}

/** What a share of the window means, in words. */
function describe(buffer: Buffer): string {
  if (typeof buffer === "number") return "an exact number of tokens"
  const percent = Number.parseFloat(buffer)
  if (!Number.isFinite(percent)) return "a share of the window"
  return `compact at ${(100 - percent).toFixed(0)}% full`
}

/** Parses what the operator typed: "35%" or "90000". */
export function parseCustom(text: string): Buffer | undefined {
  const trimmed = text.trim().toLowerCase().replace(/[\s,_]/g, "")
  if (!trimmed) return undefined
  if (trimmed.endsWith("%")) {
    const percent = Number.parseFloat(trimmed.slice(0, -1))
    if (!Number.isFinite(percent) || percent < 1 || percent >= 100) return undefined
    return `${percent}%` as Buffer
  }
  const tokens = Number.parseFloat(trimmed)
  if (!Number.isFinite(tokens) || tokens < 0) return undefined
  return Math.round(tokens)
}
