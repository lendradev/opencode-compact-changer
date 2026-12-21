/**
 * The compaction size changer: the server half.
 *
 * OpenCode's compaction settings are global, so a chosen size is written to
 * the global config and every model follows it. The server half keeps that
 * true across sessions: when a session becomes the one in use, the size that
 * session remembers is put back in force, so a session that had chosen a size
 * gets it again rather than the default.
 */
import type { Plugin } from "@opencode/plugin"
import { applyBuffer, bufferInForce } from "./apply.ts"
import { readMemory, resolveBuffer } from "./memory.ts"

export const compactChanger = {
  id: "compact-changer",
  async setup(ctx: Plugin.Context) {
    const stream = ctx.event.subscribe({ types: ["session.viewed"] })
    void (async () => {
      for await (const event of stream) {
        const sessionID = (event as { data?: { sessionID?: string } }).data?.sessionID
        if (!sessionID) continue
        const wanted = resolveBuffer(readMemory(), sessionID)
        if (wanted === undefined) continue
        if (bufferInForce() === wanted) continue
        applyBuffer(wanted)
      }
    })()
  },
}

export default compactChanger
