import { Timer } from 'three'

/**
 * Stands in for three's retired `Clock` inside React Three Fiber, running on
 * its replacement, `Timer`. It keeps the parts of `Clock` that library uses.
 * `scripts/build/swapThreeClock.js` puts it in place.
 */
export class FrameClock {
  #timer = new Timer()

  autoStart = true
  running = false
  // Fiber writes these two itself when it runs with frameloop="never".
  oldTime = 0
  elapsedTime = 0

  start() {
    this.#timer.reset()
    this.oldTime = performance.now()
    this.elapsedTime = 0
    this.running = true
  }

  stop() {
    this.getDelta()
    this.running = false
    this.autoStart = false
  }

  getElapsedTime() {
    this.getDelta()
    return this.elapsedTime
  }

  /** Seconds since the last call. The first call starts the clock. */
  getDelta() {
    if (this.autoStart && !this.running) {
      this.start()
      return 0
    }
    if (!this.running) return 0
    const delta = this.#timer.update().getDelta()
    this.oldTime = performance.now()
    this.elapsedTime += delta
    return delta
  }
}
