import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FrameClock } from './frameClock.js'

describe('FrameClock', () => {
  let now

  beforeEach(() => {
    now = 5000
    vi.spyOn(performance, 'now').mockImplementation(() => now)
  })

  afterEach(() => vi.restoreAllMocks())

  it('starts on the first call, then gives the seconds between frames', () => {
    const clock = new FrameClock()
    now += 3000
    expect(clock.getDelta()).toBe(0)
    now += 16
    expect(clock.getDelta()).toBeCloseTo(0.016)
    now += 34
    expect(clock.getDelta()).toBeCloseTo(0.034)
    expect(clock.elapsedTime).toBeCloseTo(0.05)
  })

  it('starts again from zero without counting the time it was stopped', () => {
    const clock = new FrameClock()
    clock.start()
    now += 100
    clock.stop()
    expect(clock.elapsedTime).toBeCloseTo(0.1)
    now += 9000
    expect(clock.getDelta()).toBe(0)
    clock.start()
    expect(clock.elapsedTime).toBe(0)
    now += 20
    expect(clock.getDelta()).toBeCloseTo(0.02)
  })
})
