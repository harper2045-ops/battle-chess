import { describe, expect, it } from 'vitest'
import { squareToWorld } from './captureAnimation.js'
import {
  getQuietMoveAction,
  getQuietMovePose,
  getQuietMoveYaw,
  quietMoveDistance,
  quietMoveDuration,
  restingYaw,
  stepAside,
} from './moveAnimation.js'

describe('3D quiet move presentation', () => {
  it('scales duration with board distance', () => {
    expect(quietMoveDistance('e2', 'e4')).toBe(2)
    expect(quietMoveDuration('e2', 'e4')).toBeGreaterThan(
      quietMoveDuration('e2', 'e3'),
    )
    expect(quietMoveDuration('e2', 'e4', true)).toBe(80)
  })

  it('treats knight jumps as hypot distance', () => {
    expect(quietMoveDistance('b1', 'c3')).toBeCloseTo(Math.hypot(1, 2))
  })

  it('plays walk then settles to idle', () => {
    expect(getQuietMoveAction(0)).toBe('walk')
    expect(getQuietMoveAction(0.5)).toBe('walk')
    expect(getQuietMoveAction(1)).toBe('idle')
    expect(getQuietMoveAction(0.5, true)).toBe('idle')
  })

  it('slides from origin to destination', () => {
    const event = { from: 'e2', to: 'e4' }
    expect(getQuietMovePose(event, 0)).toEqual(squareToWorld('e2'))
    expect(getQuietMovePose(event, 1)).toEqual(squareToWorld('e4'))
    const mid = getQuietMovePose(event, 0.5)
    expect(mid[0]).toBeCloseTo(squareToWorld('e2')[0])
    expect(mid[2]).toBeLessThan(squareToWorld('e2')[2])
    expect(mid[2]).toBeGreaterThan(squareToWorld('e4')[2])
  })

  it('walks at a steady pace, knights on the ground like everyone else', () => {
    const event = { from: 'b1', to: 'c3' }
    let last = getQuietMovePose(event, 0)
    for (let t = 0.01; t <= 1; t += 0.01) {
      const next = getQuietMovePose(event, t)
      expect(next[1]).toBe(0)
      expect(Math.hypot(next[0] - last[0], next[2] - last[2])).toBeLessThan(0.03)
      last = next
    }
  })

  it('makes pieces beside a knight step aside, away from its path', () => {
    const b2 = stepAside('b2', 'b1', 'c3')
    const c2 = stepAside('c2', 'b1', 'c3')
    expect(b2[0]).toBeLessThan(-0.15)
    expect(c2[0]).toBeGreaterThan(0.15)
    expect(stepAside('b1', 'b1', 'c3')).toEqual([0, 0])
    expect(stepAside('h7', 'b1', 'c3')).toEqual([0, 0])
    // Straight and diagonal walkers have room already.
    expect(stepAside('b3', 'a1', 'a8')).toEqual([0, 0])
    expect(stepAside('b1', 'a1', 'h8')).toEqual([0, 0])
  })

  it('yaws toward the destination while walking then settles', () => {
    const event = { from: 'a2', to: 'a4' }
    // a-file north: dx=0, dz negative → travel yaw 0 for white
    expect(getQuietMoveYaw(event, 0.5, 'w')).toBeCloseTo(0)
    expect(getQuietMoveYaw(event, 1, 'w')).toBeCloseTo(restingYaw('w'))

    const lateral = { from: 'e2', to: 'h2' }
    // East along the rank: front is -Z at yaw 0, and a quarter turn right is -PI/2.
    expect(getQuietMoveYaw(lateral, 0.4, 'w')).toBeCloseTo(-Math.PI / 2)
    expect(getQuietMoveYaw(lateral, 1, 'b')).toBeCloseTo(restingYaw('b'))
  })
})
