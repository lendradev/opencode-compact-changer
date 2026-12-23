/**
 * The compaction size, read from and written to the global OpenCode config.
 *
 * OpenCode has no per-model compaction setting: `compaction.buffer` is global
 * and every model follows it. What is per-model is the window a model may
 * use, `providers.<id>.models.<mid>.limit`, and that window is what decides
 * when a conversation is compacted.
 */
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs"
import os from "node:os"
import path from "node:path"

/** A model's window, as the config declares it. */
export interface ModelLimit {
  readonly context?: number
  readonly input?: number
  readonly output?: number
}

/** The config file OpenCode reads its settings from. */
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

/** Writes the config out, so a watcher never reads a half-written file. */
export function writeConfig(config: Record<string, unknown>, file = globalConfigPath()): void {
  const directory = path.dirname(file)
  const temporary = path.join(directory, `.${path.basename(file)}.compact-changer.tmp`)
  writeFileSync(temporary, `${JSON.stringify(config, null, 2)}\n`, "utf8")
  renameSync(temporary, file)
}

/** One model the config declares, with the window it declares. */
export interface DeclaredModel {
  readonly key: string
  readonly providerID: string
  readonly modelID: string
  readonly limit: ModelLimit
}

/**
 * Every model the config declares a limit for. A model the config does not
 * mention keeps the window OpenCode's catalog gives it.
 */
export function readDeclaredModels(file = globalConfigPath()): DeclaredModel[] {
  const config = readConfig(file)
  const providers = config.providers
  if (typeof providers !== "object" || providers === null || Array.isArray(providers)) return []
  const declared: DeclaredModel[] = []
  for (const [providerID, provider] of Object.entries(providers as Record<string, unknown>)) {
    if (typeof provider !== "object" || provider === null || Array.isArray(provider)) continue
    const models = (provider as { models?: unknown }).models
    if (typeof models !== "object" || models === null || Array.isArray(models)) continue
    for (const [modelID, model] of Object.entries(models as Record<string, unknown>)) {
      if (typeof model !== "object" || model === null || Array.isArray(model)) continue
      const limit = (model as { limit?: unknown }).limit
      const values = typeof limit === "object" && limit !== null && !Array.isArray(limit) ? (limit as ModelLimit) : {}
      const entry: ModelLimit = {
        ...(typeof values.context === "number" ? { context: values.context } : {}),
        ...(typeof values.input === "number" ? { input: values.input } : {}),
        ...(typeof values.output === "number" ? { output: values.output } : {}),
      }
      declared.push({ key: `${providerID}/${modelID}`, providerID, modelID, limit: entry })
    }
  }
  return declared
}

/**
 * Writes a window into every named model of the config. A model the config
 * does not declare is left alone, so it keeps OpenCode's own window.
 */
export function writeModelLimits(limits: Record<string, ModelLimit>, file = globalConfigPath()): void {
  const config = readConfig(file)
  const providers = config.providers
  if (typeof providers !== "object" || providers === null || Array.isArray(providers)) return
  const next: Record<string, unknown> = { ...(providers as Record<string, unknown>) }
  for (const declared of readDeclaredModels(file)) {
    const limit = limits[declared.key]
    if (!limit) continue
    const provider = next[declared.providerID]
    if (typeof provider !== "object" || provider === null || Array.isArray(provider)) continue
    const models = (provider as { models?: unknown }).models
    if (typeof models !== "object" || models === null || Array.isArray(models)) continue
    const nextModels: Record<string, unknown> = { ...(models as Record<string, unknown>) }
    const model = nextModels[declared.modelID]
    if (typeof model !== "object" || model === null || Array.isArray(model)) continue
    nextModels[declared.modelID] = { ...(model as Record<string, unknown>), limit }
    next[declared.providerID] = { ...(provider as Record<string, unknown>), models: nextModels }
  }
  config.providers = next
  writeConfig(config, file)
}

/**
 * Removes the window the plugin wrote, so the model keeps OpenCode's own.
 * The rest of the model's settings, its output limit for one, stay.
 */
export function clearModelContexts(file = globalConfigPath()): void {
  const config = readConfig(file)
  const providers = config.providers
  if (typeof providers !== "object" || providers === null || Array.isArray(providers)) return
  const next: Record<string, unknown> = { ...(providers as Record<string, unknown>) }
  for (const declared of readDeclaredModels(file)) {
    const provider = next[declared.providerID]
    if (typeof provider !== "object" || provider === null || Array.isArray(provider)) continue
    const models = (provider as { models?: unknown }).models
    if (typeof models !== "object" || models === null || Array.isArray(models)) continue
    const nextModels: Record<string, unknown> = { ...(models as Record<string, unknown>) }
    const model = nextModels[declared.modelID]
    if (typeof model !== "object" || model === null || Array.isArray(model)) continue
    const limit = (model as { limit?: unknown }).limit
    if (typeof limit !== "object" || limit === null || Array.isArray(limit)) continue
    const rest = { ...(limit as ModelLimit) }
    delete rest.context
    const nextModel = { ...(model as Record<string, unknown>) }
    if (Object.keys(rest).length) nextModel.limit = rest
    else delete nextModel.limit
    nextModels[declared.modelID] = nextModel
    next[declared.providerID] = { ...(provider as Record<string, unknown>), models: nextModels }
  }
  config.providers = next
  writeConfig(config, file)
}

/**
 * Removes the global buffer. It applies to every model at once and shifts
 * every model's compaction point, which is exactly what a per-model size
 * cannot live with.
 */
export function clearBuffer(file = globalConfigPath()): void {
  const config = readConfig(file)
  const compaction = config.compaction
  if (typeof compaction !== "object" || compaction === null || Array.isArray(compaction)) return
  const next: Record<string, unknown> = { ...(compaction as Record<string, unknown>) }
  delete next.buffer
  if (Object.keys(next).length) config.compaction = next
  else delete config.compaction
  writeConfig(config, file)
}
