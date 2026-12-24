import { describe, expect, it } from 'vitest'
import { squareToWorld } from './captureAnimation.js'
import { GOLEM_GROWTH, mealPose, planMeal, signatureFor } from './signatures.js'
import timing from './signatureTiming.json'

const REACH = 0.5
const meal = (from, to, color = 'w') => ({
  id: 1,
  attacker: { type: 'r', color },
  defender: { type: 'q', color: color === 'w' ? 'b' : 'w' },
  from,
  to,
  defenderSquare: to,
})
const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2])

describe('signature fights', () => {
  it('is only for the rook taking the queen', () => {
    for (const a of 'pnbrqk') {
      for (const d of 'pnbrqk') {
        const kind = signatureFor({ attacker: { type: a }, defender: { type: d } })
        expect(kind).toBe(a === 'r' && d === 'q' ? 'eat' : null)
      }
    }
  })

  it('has its moments in order', () => {
    const { grab, lifted, tipped, bites, gulped, duration } = timing.eat
    const moments = [0, grab, lifted, tipped, ...bites, gulped, duration]
    expect([...moments].sort((x, y) => x - y)).toEqual(moments)
  })

  it.each([['a1', 'a8'], ['d4', 'e4'], ['h5', 'b5']])('eats the queen from %s to %s', (from, to) => {
    for (const color of ['w', 'b']) {
      const plan = planMeal(meal(from, to, color), { reach: REACH })
      const start = mealPose(plan, 0)
      expect(flat(start.attacker.position, squareToWorld(from))).toBeCloseTo(0)
      expect(start.attacker.scale).toBe(1)
      expect(start.defender).toMatchObject({ held: 0, tipped: 0, swallowed: 0, visible: true })

      const grab = mealPose(plan, plan.grabAt)
      expect(flat(grab.attacker.position, squareToWorld(to))).toBeCloseTo(REACH)
      expect(grab.attacker.scale).toBeCloseTo(GOLEM_GROWTH)

      const between = mealPose(plan, (plan.bitesAt[0] + plan.bitesAt[1]) / 2)
      expect(between.defender.held).toBe(1)
      expect(between.defender.tipped).toBe(1)
      expect(between.defender.swallowed).toBeGreaterThan(0.2)
      expect(between.defender.swallowed).toBeLessThan(0.7)
      expect(mealPose(plan, plan.gulpedAt).defender.swallowed).toBeCloseTo(1)

      const end = mealPose(plan, plan.duration)
      expect(flat(end.attacker.position, squareToWorld(to))).toBeCloseTo(0)
      expect(end.attacker.scale).toBeCloseTo(1)
      expect(end.defender.visible).toBe(false)
    }
  })

  it('never jumps', () => {
    const plan = planMeal(meal('a1', 'a5'), { reach: REACH })
    let last = mealPose(plan, 0)
    for (let t = 1 / 60; t <= plan.duration; t += 1 / 60) {
      const next = mealPose(plan, t)
      expect(flat(next.attacker.position, last.attacker.position)).toBeLessThan(0.08)
      expect(Math.abs(next.attacker.scale - last.attacker.scale)).toBeLessThan(0.02)
      last = next
    }
  })

  it('is quicker in short mode', () => {
    const event = meal('a1', 'a5')
    expect(planMeal(event, { mode: 'short', reach: REACH }).duration)
      .toBeLessThan(planMeal(event, { reach: REACH }).duration / 1.5)
  })
})
