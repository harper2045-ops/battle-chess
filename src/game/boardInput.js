/**
 * Touch / pointer helpers for the 3D board.
 * Presentation-only — never affects chess.js legality or outcomes.
 */

/** Default square hit-box height (world units). */
export const SQUARE_HIT_HEIGHT = 0.12

/** Taller hit-box for coarse pointers so fat-finger taps land more often. */
export const SQUARE_HIT_HEIGHT_COARSE = 0.42

/**
 * True when the environment prefers a coarse (touch-first) pointer.
 * Accepts a MediaQueryList-like, a boolean, or a matchMedia function.
 *
 * @param {MediaQueryList | boolean | ((query: string) => MediaQueryList | boolean) | null | undefined} source
 */
export function prefersCoarsePointer(source) {
  if (typeof source === 'boolean') return source

  if (source && typeof source === 'object' && 'matches' in source) {
    return Boolean(source.matches)
  }

  if (typeof source === 'function') {
    try {
      const result = source('(pointer: coarse)')
      if (typeof result === 'boolean') return result
      return Boolean(result?.matches)
    } catch {
      return false
    }
  }

  return false
}

/**
 * Resolve coarse-pointer preference from a window-like host.
 * @param {{ matchMedia?: (query: string) => MediaQueryList } | null | undefined} host
 */
export function detectCoarsePointer(host = globalThis) {
  try {
    if (typeof host?.matchMedia !== 'function') return false
    return prefersCoarsePointer(host.matchMedia.bind(host))
  } catch {
    return false
  }
}

/**
 * World-space height for the invisible / visible square pick mesh.
 * @param {boolean} coarsePointer
 */
export function getSquareHitHeight(coarsePointer) {
  return coarsePointer ? SQUARE_HIT_HEIGHT_COARSE : SQUARE_HIT_HEIGHT
}
