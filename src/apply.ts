/**
 * The compaction size, applied.
 *
 * The size a session picks is the window a model may use, written as
 * `providers.<id>.models.<mid>.limit.context`. OpenCode compacts a
 * conversation when the prompt reaches that window minus what it keeps free,
 * so the window is what decides when the compaction happens.
 *
 * The size is written as it is picked: picking 1,000,000 writes a window of
 * 1,000,000. A model that is excluded from the plugin keeps the window it
 * has.
 */
import { isExcluded } from "./options.ts"
import {
  clearBuffer as clearConfiguredBuffer,
  clearModelContexts,
  readDeclaredModels,
  writeModelLimits,
  type ModelLimit,
} from "./settings.ts"

/**
 * The window each model gets for the picked size. A model that is excluded
 * is left out, so it keeps the window it has.
 *
 * An input limit is the model's own cap on the prompt and stays as it is: it
 * is a real limit, not something the plugin wrote.
 */
export function limitsFor(size: number, file?: string, exclude: readonly string[] = []): Record<string, ModelLimit> {
  const limits: Record<string, ModelLimit> = {}
  for (const model of readDeclaredModels(file)) {
    if (isExcluded(model.key, exclude)) continue
    const { output, input } = model.limit
    limits[model.key] = {
      ...(output !== undefined ? { output } : {}),
      ...(input !== undefined ? { input } : {}),
      context: size,
    }
  }
  return limits
}

/**
 * Writes the size to the global config: the window of every model that is not
 * excluded, and no global buffer, which would override the windows.
 */
export function applySize(size: number | undefined, file?: string, exclude: readonly string[] = []): void {
  if (size === undefined) return
  clearConfiguredBuffer(file)
  writeModelLimits(limitsFor(size, file, exclude), file)
}

/**
 * Puts OpenCode's own windows back: the window the plugin wrote is removed
 * from every model, and the rest of the model's settings stay. An excluded
 * model is cleared too, because the plugin may have written its window
 * before the model was excluded.
 */
export function resetSize(file?: string): void {
  clearConfiguredBuffer(file)
  clearModelContexts(file)
}

/**
 * The size the config is in force at, or undefined when the models that are
 * not excluded do not share one window.
 */
export function sizeInForce(file?: string, exclude: readonly string[] = []): number | undefined {
  const contexts = readDeclaredModels(file)
    .filter((model) => !isExcluded(model.key, exclude))
    .map((model) => model.limit.context)
    .filter((context): context is number => typeof context === "number" && context > 0)
  if (!contexts.length) return undefined
  const first = contexts[0]
  return contexts.every((context) => context === first) ? first : undefined
}
