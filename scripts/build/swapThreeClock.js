import { fileURLToPath } from 'node:url'

const FRAME_CLOCK = fileURLToPath(
  new URL('../../src/components/frameClock.js', import.meta.url),
)
const FIBER = /[\\/]@react-three[\\/]fiber[\\/]dist[\\/]/
const OLD_CLOCK = /new THREE\.Clock\(\)/g

/**
 * React Three Fiber 9 still creates three's retired `Clock`, which logs a
 * warning on every load. This swaps in our `FrameClock` as the game is built;
 * nothing in node_modules is edited. Once Fiber stops using `Clock` this does
 * nothing, and it can be deleted along with `frameClock.js`.
 */
export function swapThreeClock() {
  return {
    name: 'swap-three-clock',
    transform(code, id) {
      if (!FIBER.test(id) || code.search(OLD_CLOCK) === -1) return null
      return {
        code:
          `import { FrameClock } from ${JSON.stringify(FRAME_CLOCK)};\n` +
          code.replace(OLD_CLOCK, 'new FrameClock()'),
        map: null,
      }
    },
  }
}
