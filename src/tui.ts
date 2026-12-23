/**
 * The compaction size changer: the TUI half.
 *
 * One command, `/compact-size`, opens a picker that sets the compaction
 * point. The point is the size of the prompt at which the conversation is
 * compacted, and it holds for the session that picked it and for the
 * sessions after it.
 */
import type { Plugin } from "@opencode/plugin/tui"
import { applySize, resetSize, sizeInForce } from "./apply.ts"
import { readMemory, rememberChoice, writeMemory, latestSize } from "./memory.ts"
import { readOptions } from "./options.ts"

/** The sizes offered: a fixed point in tokens. */
export const SIZE_PRESETS: readonly number[] = [
  100_000, 200_000, 300_000, 400_000, 500_000, 600_000, 700_000, 800_000, 900_000, 1_000_000,
]

export const compactChangerTui = {
  id: "compact-changer",
  async setup(ctx: Plugin.Context) {
    const { exclude } = readOptions(ctx.options)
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
            void open(ctx, exclude)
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

async function open(ctx: Plugin.Context, exclude: readonly string[]) {
  const sessionID = currentSessionID(ctx)
  const inForce = sizeInForce(undefined, exclude)
  const choice = await ctx.ui.dialog.select<number>({
    title: "Compact size",
    placeholder: "The size of the prompt at which the conversation is compacted",
    options: [
      ...SIZE_PRESETS.map((value) => ({
        title: value === 1_000_000 ? "1,000,000 tokens" : `${value.toLocaleString()} tokens`,
        value,
        description: "Compact at this size",
      })),
      {
        title: "Custom value…",
        value: -1,
        description: "Type a token count such as \"750000\"",
      },
      {
        title: "Reset to OpenCode's default",
        value: -2,
        description: "Remove the size and let OpenCode pick",
      },
    ],
  })
  if (choice === undefined) return

  if (choice === -2) {
    reset(ctx, sessionID, exclude)
    return
  }

  let size = choice
  if (choice === -1) {
    const typed = await ctx.ui.dialog.prompt({
      title: "Compact size",
      description: "A token count such as \"750000\"",
      placeholder: "750000",
      value: inForce !== undefined ? String(inForce) : "500000",
    })
    if (!typed) return
    const parsed = parseCustom(typed)
    if (parsed === undefined) {
      ctx.ui.toast.show({
        title: "Compact size",
        message: `"${typed}" is not a token count`,
        variant: "error",
      })
      return
    }
    size = parsed
  }

  applySize(size, undefined, exclude)
  const memory = rememberChoice(readMemory(), sessionID, size)
  writeMemory(memory)
  ctx.ui.toast.show({
    title: "Compact size",
    message: `Compacting at ${size.toLocaleString()} tokens`,
    variant: "success",
  })
}

/** Puts OpenCode's own windows back in force and forgets the choice. */
function reset(ctx: Plugin.Context, sessionID: string | undefined, exclude: readonly string[]) {
  const memory = readMemory()
  const sessions = { ...memory.sessions }
  if (sessionID) delete sessions[sessionID]
  const remaining = latestSize({ sessions })
  writeMemory({ sessions, ...(remaining !== undefined ? { fallback: remaining } : {}) })
  if (remaining !== undefined) applySize(remaining, undefined, exclude)
  else resetSize()
  ctx.ui.toast.show({ title: "Compact size", message: "OpenCode's default is back in force", variant: "success" })
}

/** Parses what the operator typed: "750000". */
export function parseCustom(text: string): number | undefined {
  const trimmed = text.trim().toLowerCase().replace(/[\s,_]/g, "")
  if (!trimmed) return undefined
  const tokens = Number.parseFloat(trimmed)
  if (!Number.isFinite(tokens) || tokens <= 0) return undefined
  return Math.round(tokens)
}
