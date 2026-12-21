/**
 * The compaction size lives in the global OpenCode config, because that is the
 * only place OpenCode reads it from. `compaction.buffer` accepts a share of
 * the model's window ("20%") or a token count, and applies to every model, so
 * one setting covers every session and every model.
 */
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs"
import os from "node:os"
import path from "node:path"

/** A share of the model's window, such as "20%". OpenCode accepts 1% up to but not including 100%. */
export type Percent = `${number}%`

/** A token count. OpenCode reads it as an absolute number of tokens. */
export type TokenCount = number

export type Buffer = Percent | TokenCount

export interface CompactionSettings {
  readonly buffer?: Buffer
  readonly auto?: boolean
  readonly background?: boolean
  readonly keep?: number
}

/** The config file OpenCode reads the compaction settings from. */
export function globalConfigPath(): string {
  const directory = process.env.OPENCODE_CONFIG_DIR ?? path.join(os.homedir(), ".config", "opencode")
  const json = path.join(directory, "opencode.json")
  const jsonc = path.join(directory, "opencode.jsonc")
  if (existsSync(jsonc) && !existsSync(json)) return jsonc
  return json
}

/**
 * Parses the config file. OpenCode's own config may hold comments, so a JSON
 * file that does not parse is reported rather than silently overwritten.
 */
export function readConfig(file = globalConfigPath()): Record<string, unknown> {
  if (!existsSync(file)) return {}
  const text = readFileSync(file, "utf8")
  if (!text.trim()) return {}
  try {
    const parsed: unknown = JSON.parse(text)
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {}
  } catch (cause) {
    throw new Error(`Cannot parse ${file}: ${(cause as Error).message}`)
  }
}

/**
 * Writes the compaction settings into the config file. The file is written to a
 * sibling temp file and renamed, so a watcher never reads a half-written config.
 */
export function writeCompaction(settings: CompactionSettings, file = globalConfigPath()): void {
  const config = readConfig(file)
  const current =
    typeof config.compaction === "object" && config.compaction !== null && !Array.isArray(config.compaction)
      ? (config.compaction as Record<string, unknown>)
      : {}
  const next: Record<string, unknown> = { ...current }
  if (settings.buffer !== undefined) next.buffer = settings.buffer
  if (settings.auto !== undefined) next.auto = settings.auto
  if (settings.background !== undefined) next.background = settings.background
  if (settings.keep !== undefined) next.keep = { ...(typeof current.keep === "object" ? current.keep : {}), tokens: settings.keep }
  config.compaction = next
  writeConfig(config, file)
}

/** Writes the config out, so a watcher never reads a half-written file. */
function writeConfig(config: Record<string, unknown>, file: string): void {
  const directory = path.dirname(file)
  const temporary = path.join(directory, `.${path.basename(file)}.compact-changer.tmp`)
  writeFileSync(temporary, `${JSON.stringify(config, null, 2)}\n`, "utf8")
  renameSync(temporary, file)
}

/** Removes the buffer, so OpenCode's own default takes over again. */
export function clearBuffer(file = globalConfigPath()): void {
  const config = readConfig(file)
  if (typeof config.compaction !== "object" || config.compaction === null || Array.isArray(config.compaction)) return
  const next: Record<string, unknown> = { ...(config.compaction as Record<string, unknown>) }
  delete next.buffer
  if (Object.keys(next).length === 0) delete config.compaction
  else config.compaction = next
  writeConfig(config, file)
}

/** The compaction settings currently in force, as OpenCode resolves them. */
export function readCompaction(file = globalConfigPath()): CompactionSettings {
  const config = readConfig(file)
  const compaction =
    typeof config.compaction === "object" && config.compaction !== null && !Array.isArray(config.compaction)
      ? (config.compaction as Record<string, unknown>)
      : {}
  const buffer = compaction.buffer
  const keep =
    typeof compaction.keep === "object" && compaction.keep !== null && !Array.isArray(compaction.keep)
      ? (compaction.keep as Record<string, unknown>).tokens
      : undefined
  return {
    ...(typeof buffer === "string" || typeof buffer === "number" ? { buffer: buffer as Buffer } : {}),
    ...(typeof compaction.auto === "boolean" ? { auto: compaction.auto } : {}),
    ...(typeof compaction.background === "boolean" ? { background: compaction.background } : {}),
    ...(typeof keep === "number" ? { keep } : {}),
  }
}

/** A human-readable form of the buffer, for the dialog. */
export function describeBuffer(buffer: Buffer | undefined): string {
  if (buffer === undefined) return "OpenCode default"
  if (typeof buffer === "number") return `${buffer.toLocaleString()} tokens`
  return `${buffer} of the window`
}

/** OpenCode's own fallback when no buffer is set: 15% of the window, and at least 16k tokens. */
export const DEFAULT_BUFFER: Percent = "15%"
