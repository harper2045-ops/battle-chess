import { describe, expect, it, vi } from 'vitest'
import { createClockController } from './clock.js'
import { createPresentationGate } from './presentationGate.js'

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('presentation gate', () => {
  it('lets a move through at once when nothing is playing', async () => {
    const gate = createPresentationGate()
    expect(gate.isBusy()).toBe(false)
    await expect(gate.whenIdle()).resolves.toBeUndefined()
  })

  it('holds the reply until the current animation finishes', async () => {
    const gate = createPresentationGate()
    const reply = vi.fn()
    gate.begin(1)
    gate.whenIdle().then(reply)
    await settle()
    expect(reply).not.toHaveBeenCalled()

    expect(gate.finish(1)).toBe(true)
    await settle()
    expect(reply).toHaveBeenCalledTimes(1)
  })

  it('ignores a late finish from an animation that was replaced', async () => {
    const gate = createPresentationGate()
    const reply = vi.fn()
    gate.begin(1)
    gate.whenIdle().then(reply)
    gate.begin(2)

    expect(gate.finish(1)).toBe(false)
    await settle()
    expect(reply).not.toHaveBeenCalled()
    expect(gate.finish(2)).toBe(true)
    await settle()
    expect(reply).toHaveBeenCalledTimes(1)
  })

  it('releases waiters on clear and ignores the dropped animation', async () => {
    const gate = createPresentationGate()
    const reply = vi.fn()
    gate.begin(1)
    gate.whenIdle().then(reply)
    gate.clear()
    await settle()

    expect(reply).toHaveBeenCalledTimes(1)
    expect(gate.finish(1)).toBe(false)
  })
})

describe('clock during an animation', () => {
  it('charges neither side for the time a fight takes', () => {
    let time = 0
    const clock = createClockController('1+0', () => time)
    time = 2_000
    clock.completeMove('w', 'b')
    clock.pause()
    time = 9_000
    clock.resume()
    time = 10_000

    expect(clock.getState().remainingMs).toEqual({ w: 58_000, b: 59_000 })
    expect(clock.getState().activeColor).toBe('b')
  })
})
