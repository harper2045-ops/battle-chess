import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { createCaptureEvent, createQuietMoveEvent } from './battleEvents.js'
import { squareToWorld } from './captureAnimation.js'
import { crowningPose, isCrowning, planCrowning } from './crowning.js'

const walk = createQuietMoveEvent(new Chess('4k3/6P1/8/8/8/8/8/4K3 w - - 0 1').move('g8=N'), 4)
const capture = createCaptureEvent(new Chess('4k3/8/8/8/8/8/1p6/R3K3 b - - 0 1').move('bxa1=Q'), 5)
const plain = createQuietMoveEvent(new Chess().move('e4'), 6)

describe('the promotion', () => {
  it('is only for promotions, and only with battles on', () => {
    expect(isCrowning(walk, true)).toBe(true)
    expect(isCrowning(capture, true)).toBe(true)
    expect(isCrowning(walk, false)).toBe(false)
    expect(isCrowning(plain, true)).toBe(false)
    expect(isCrowning(null, true)).toBe(false)
  })

  it.each([['walking', walk, 'g8', 'w', 'n'], ['capturing', capture, 'a1', 'b', 'q']])(
    'turns the pawn into the chosen piece after %s', (_, event, square, color, type) => {
      const plan = planCrowning(event)
      expect(plan).toMatchObject({ pawn: { type: 'p', color }, piece: { type, color }, square: squareToWorld(square) })
      const start = crowningPose(plan, 0)
      expect(start).toMatchObject({ pawn: { visible: true, gilt: 0 }, piece: { visible: false }, light: { beam: 0, burst: 0 } })
      expect(start.pawn.yaw).toBeCloseTo(plan.homeYaw)
      const before = crowningPose(plan, plan.swapAt - 1e-6)
      expect(before.pawn.gilt).toBeCloseTo(1)
      // He faces his own army.
      expect(Math.cos(before.pawn.yaw - plan.homeYaw)).toBeCloseTo(-1)
      const end = crowningPose(plan, plan.duration)
      expect(end).toMatchObject({ pawn: { visible: false }, piece: { visible: true, scale: 1, gilt: 0 }, light: { beam: 0, burst: 1 } })
      expect(Math.cos(end.piece.yaw - plan.homeYaw)).toBeCloseTo(1)
    })

  it('never shows both or neither, and follows the battle speed', () => {
    const plan = planCrowning(walk)
    for (let t = 0; t <= plan.duration; t += 1 / 60) {
      const { pawn, piece } = crowningPose(plan, t)
      expect(pawn.visible).toBe(!piece.visible)
    }
    expect(planCrowning(walk, { mode: 'fastest' }).duration).toBeCloseTo(plan.duration / 3)
  })
})
