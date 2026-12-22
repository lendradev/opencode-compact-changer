/**
 * The arithmetic behind the compaction point.
 *
 * OpenCode compacts a conversation when the prompt reaches the model's
 * window minus what it keeps free: `W - max(15% of W, 16k)`. There is no
 * setting for that point per model, but the window a model may use is set
 * per model, and the point follows from it. So a chosen size is written as
 * the window that puts the point at that size.
 */

/** What OpenCode keeps free below the window, as a share of it. */
export const RESERVE_SHARE = 0.15

/** What OpenCode keeps free below the window, as tokens, when the share is less. */
export const RESERVE_MIN = 16_000

/**
 * The window a model may use for the compaction point to land on `ceiling`.
 * The point is `W - max(15% of W, 16k)`, so the window is the ceiling plus
 * the reserve that window carries.
 */
export function windowForCeiling(ceiling: number): number {
  const window = Math.ceil(ceiling / (1 - RESERVE_SHARE))
  const reserve = Math.max(Math.floor(window * RESERVE_SHARE), window >= 2 * RESERVE_MIN ? RESERVE_MIN : 0)
  return ceiling + reserve
}

/**
 * The compaction point OpenCode derives from a window: the window minus what
 * it keeps free.
 */
export function ceilingForWindow(window: number): number {
  const reserve = Math.max(Math.floor(window * RESERVE_SHARE), window >= 2 * RESERVE_MIN ? RESERVE_MIN : 0)
  return window - reserve
}

/**
 * The window a model may use, the smaller of its input limit and its context
 * limit, which is the window OpenCode compacts against.
 */
export function inputWindow(limit: { context?: number; input?: number }): number {
  const context = limit.context ?? 0
  const input = limit.input ?? 0
  if (input && context) return Math.min(input, context)
  return input || context
}
