/**
 * The compaction size, applied.
 *
 * OpenCode compacts a conversation when the prompt reaches the model's
 * window minus what it keeps free: `W - max(15% of W, 16k)`. The size a
 * session picked is the point that compaction should happen at, so the
 * window each model may use is written to reach that point.
 *
 * A model whose own window is below the picked size keeps its own window, so
 * OpenCode's own compaction point stays in force for it.
 */
import { ceilingForWindow, inputWindow, windowForCeiling } from "./limits.ts"
import {
  clearBuffer as clearConfiguredBuffer,
  readDeclaredModels,
  writeModelLimits,
  type ModelLimit,
} from "./settings.ts"

/**
 * The window each model needs to compact at `size`. A model whose own window
 * is already below `size` keeps its own window: its compaction point cannot
 * be raised past the window it has.
 */
export function limitsFor(size: number, file?: string): Record<string, ModelLimit> {
  const window = windowForCeiling(size)
  const limits: Record<string, ModelLimit> = {}
  for (const model of readDeclaredModels(file)) {
    const own = inputWindow(model.limit)
    const context = own > 0 && own < size ? own : window
    const { input: _input, ...rest } = model.limit
    limits[model.key] = { ...rest, context }
  }
  return limits
}

/**
 * Writes the size to the global config: the window of every declared model,
 * and no global buffer, which would otherwise override the windows.
 */
export function applySize(size: number | undefined, file?: string): void {
  if (size === undefined) return
  clearConfiguredBuffer(file)
  writeModelLimits(limitsFor(size, file), file)
}

/** Removes the buffer, so OpenCode's own windows take over again. */
export function clearBuffer(): void {
  clearConfiguredBuffer()
}

/**
 * The size the config is in force at, or undefined when the config holds no
 * size. A config whose windows are OpenCode's own holds none.
 */
export function sizeInForce(file?: string): number | undefined {
  const models = readDeclaredModels(file)
  if (!models.length) return undefined
  const ceilings = models
    .map((model) => ceilingForWindow(inputWindow(model.limit)))
    .filter((ceiling) => ceiling > 0)
  if (!ceilings.length) return undefined
  const first = ceilings[0]
  return ceilings.every((ceiling) => ceiling === first) ? first : undefined
}
