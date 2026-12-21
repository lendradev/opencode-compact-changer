/**
 * The compaction size, applied.
 *
 * OpenCode reads `compaction.buffer` from the global config and applies it to
 * every model, so the setting is written there and every session follows it.
 * The config file is watched by OpenCode, so a write takes effect without a
 * restart.
 */
import { clearBuffer as clearConfiguredBuffer, readCompaction, writeCompaction, type Buffer } from "./settings.ts"

/** Writes the buffer to the global config, keeping the other compaction settings. */
export function applyBuffer(buffer: Buffer | undefined): void {
  if (buffer === undefined) return
  const current = readCompaction()
  if (current.buffer === buffer) return
  writeCompaction({ buffer })
}

/** Removes the buffer, so OpenCode's own default takes over again. */
export function clearBuffer(): void {
  clearConfiguredBuffer()
}

/** The buffer that is in force, or undefined when the config holds none. */
export function bufferInForce(): Buffer | undefined {
  return readCompaction().buffer
}
