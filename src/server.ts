/**
 * The compaction size changer: the server half.
 *
 * The size a session picks is written to the global config, so it holds for
 * every model of the provider. The server half keeps that true across
 * sessions: when a session becomes the one in use, the size that session
 * remembers is put back in force, so a session that had chosen a size gets
 * it again rather than the default.
 */
import type { Plugin } from "@opencode/plugin"
import { applySize, sizeInForce } from "./apply.ts"
import { readMemory, resolveSize } from "./memory.ts"
import { readOptions } from "./options.ts"

export const compactChanger = {
  id: "compact-changer",
  async setup(ctx: Plugin.Context) {
    const { exclude } = readOptions(ctx.options)
    const stream = ctx.event.subscribe({ types: ["session.viewed"] })
    void (async () => {
      for await (const event of stream) {
        const sessionID = (event as { data?: { sessionID?: string } }).data?.sessionID
        if (!sessionID) continue
        const wanted = resolveSize(readMemory(), sessionID)
        if (wanted === undefined) continue
        if (sizeInForce(undefined, exclude) === wanted) continue
        applySize(wanted, undefined, exclude)
      }
    })()
  },
}

export default compactChanger
