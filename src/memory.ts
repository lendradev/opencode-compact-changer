/**
 * The compaction size the sessions remember.
 *
 * The size a session picks is kept per session here, and the session in use
 * is the one whose size is in force. A session that has not picked one
 * inherits the newest pick, so a new session starts with the size that was
 * set, the way an auto-compaction setting persists.
 *
 * The memory lives in a file beside the OpenCode config, because the TUI
 * plugin and the server plugin have separate key-value stores and both need
 * to read it.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs"
import os from "node:os"
import path from "node:path"

/** The size a session settled on: the point the conversation is compacted at. */
export type CompactSize = number

export interface SessionChoice {
  /** The size this session settled on. */
  readonly size: CompactSize
  /** When the session made the choice, as epoch milliseconds. */
  readonly at: number
}

export interface SessionMemory {
  /** The size each session remembers. */
  readonly sessions: Record<string, SessionChoice>
  /** The size a session starts with, used when no session has chosen one. */
  readonly fallback?: CompactSize
}

export const EMPTY_MEMORY: SessionMemory = { sessions: {} }

/** Where the memory lives: beside the OpenCode config, in the same directory. */
export function memoryPath(): string {
  const directory = process.env.OPENCODE_CONFIG_DIR ?? path.join(os.homedir(), ".config", "opencode")
  return path.join(directory, "compact-changer-sessions.json")
}

/** Reads the memory, tolerating a file that holds something else. */
export function parseMemory(value: unknown): SessionMemory {
  if (typeof value !== "object" || value === null) return EMPTY_MEMORY
  const raw = value as Partial<SessionMemory>
  const sessions: Record<string, SessionChoice> = {}
  if (typeof raw.sessions === "object" && raw.sessions !== null) {
    for (const [id, choice] of Object.entries(raw.sessions)) {
      if (typeof choice !== "object" || choice === null) continue
      const size = (choice as SessionChoice).size
      if (typeof size !== "number" || !Number.isFinite(size) || size <= 0) continue
      const at = (choice as SessionChoice).at
      sessions[id] = { size, at: typeof at === "number" ? at : 0 }
    }
  }
  const fallback = raw.fallback
  return {
    sessions,
    ...(typeof fallback === "number" && Number.isFinite(fallback) && fallback > 0 ? { fallback } : {}),
  }
}

/** Reads the memory from disk. A missing or unreadable file means no memory. */
export function readMemory(file = memoryPath()): SessionMemory {
  if (!existsSync(file)) return EMPTY_MEMORY
  try {
    return parseMemory(JSON.parse(readFileSync(file, "utf8")))
  } catch {
    return EMPTY_MEMORY
  }
}

/** Writes the memory, so a later session or a later run still knows the choice. */
export function writeMemory(memory: SessionMemory, file = memoryPath()): void {
  const directory = path.dirname(file)
  if (!existsSync(directory)) mkdirSync(directory, { recursive: true })
  const temporary = path.join(directory, `.${path.basename(file)}.tmp`)
  writeFileSync(temporary, `${JSON.stringify(memory, null, 2)}\n`, "utf8")
  renameSync(temporary, file)
}

/**
 * The size that should be in force for a session: the one it chose, else the
 * fallback, else undefined, which leaves OpenCode's own windows alone.
 */
export function resolveSize(memory: SessionMemory, sessionID: string | undefined): CompactSize | undefined {
  if (sessionID) {
    const choice = memory.sessions[sessionID]
    if (choice) return choice.size
  }
  return memory.fallback
}

/**
 * The most recently chosen size among the sessions, which is what a new
 * session inherits so the setting does not jump back to the default.
 */
export function latestSize(memory: SessionMemory): CompactSize | undefined {
  let latest: SessionChoice | undefined
  for (const choice of Object.values(memory.sessions)) {
    if (!latest || choice.at > latest.at) latest = choice
  }
  return latest?.size ?? memory.fallback
}

/** Remembers a session's choice, and keeps the fallback on the newest choice. */
export function rememberChoice(memory: SessionMemory, sessionID: string | undefined, size: CompactSize | undefined): SessionMemory {
  const sessions = { ...memory.sessions }
  if (sessionID && size !== undefined) sessions[sessionID] = { size, at: Date.now() }
  const fallback = size ?? latestSize({ ...memory, sessions })
  return {
    sessions,
    ...(fallback !== undefined ? { fallback } : {}),
  }
}
