/**
 * Tracks the one move or capture animation on screen, so the bot can choose its reply
 * during a fight but only play it once the fight is over. Timing only: it never knows
 * or decides anything about the chess position.
 */
export function createPresentationGate() {
  let currentId = null
  let waiting = []

  function open() {
    currentId = null
    const resolvers = waiting
    waiting = []
    resolvers.forEach((resolve) => resolve())
  }

  return {
    /** An animation started; it replaces any earlier one. */
    begin(id) {
      currentId = id
    },

    /** Returns false for an animation that is no longer the current one. */
    finish(id) {
      if (currentId === null || id !== currentId) return false
      open()
      return true
    },

    /** Drop the animation (reset, undo, mode change) and release anyone waiting. */
    clear() {
      open()
    },

    isBusy() {
      return currentId !== null
    },

    whenIdle() {
      if (currentId === null) return Promise.resolve()
      return new Promise((resolve) => waiting.push(resolve))
    },
  }
}
