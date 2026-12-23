/**
 * The plugin's options.
 *
 * `exclude` names the models the plugin leaves alone, as `provider/model`.
 * A model that is excluded keeps the window it has, so a model with a small
 * window of its own is not given the size that was picked.
 */

export interface CompactChangerOptions {
  /** The models the plugin leaves alone, as `provider/model`. */
  readonly exclude: readonly string[]
}

/** Reads the options, ignoring anything that is not a list of model names. */
export function readOptions(options: unknown): CompactChangerOptions {
  const raw = (options as { exclude?: unknown } | undefined)?.exclude
  if (!Array.isArray(raw)) return { exclude: [] }
  return {
    exclude: raw
      .filter((entry): entry is string => typeof entry === "string")
      .map((entry) => entry.trim())
      .filter((entry) => entry.length > 0),
  }
}

/** Whether a model is left alone. */
export function isExcluded(key: string, exclude: readonly string[]): boolean {
  return exclude.includes(key)
}
