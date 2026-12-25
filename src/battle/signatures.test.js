import { describe, expect, it } from 'vitest'
import { squareToWorld } from './captureAnimation.js'
import { DRIVEN, DUB_DISTANCE, DUEL_DISTANCE, GOLEM_GROWTH, duelPose, knightingPose, mealPose, planDuel, planKnighting, planMeal, planShooting, planSmash, shootingPose, signatureFor, smashPose } from './signatures.js'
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
  it('is only for the pairs with a joke of their own', () => {
    for (const a of 'pnbrqk') {
      for (const d of 'pnbrqk') {
        const kind = signatureFor({ attacker: { type: a }, defender: { type: d } })
        expect(kind).toBe({ rq: 'eat', rp: 'smash', nn: 'duel', kb: 'shoot', bn: 'dub' }[a + d] ?? null)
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

describe('the knight who loses his limbs', () => {
  const path = { step: timing.duel.duration, offsets: [0, 0] }
  const duel = (color) => ({
    id: 1,
    attacker: { type: 'n', color },
    defender: { type: 'n', color: color === 'w' ? 'b' : 'w' },
    from: 'c3',
    to: 'd5',
    defenderSquare: 'd5',
  })

  it.each(['w', 'b'])('takes one limb at a time and ends on the square (%s)', (color) => {
    const plan = planDuel(duel(color), { path })
    expect(duelPose(plan, 0)).toMatchObject({
      attacker: { action: 'walk' }, defender: { action: 'idle', lost: 0, sunk: 0 },
    })
    plan.cutsAt.forEach((cut, index) => {
      expect(duelPose(plan, cut - 0.01).defender.lost).toBe(index)
      expect(duelPose(plan, cut).defender.lost).toBe(index + 1)
    })
    const fighting = duelPose(plan, plan.cutsAt[0]).attacker.position
    expect(flat(fighting, squareToWorld('d5'))).toBeCloseTo(DUEL_DISTANCE)
    const end = duelPose(plan, plan.duration)
    expect(flat(end.attacker.position, squareToWorld('d5'))).toBeCloseTo(0)
    expect(end.defender).toMatchObject({ lost: 4, sunk: 1 })
  })

  it('sounds every blow in order, faster in short mode', () => {
    const plan = planDuel(duel('w'), { path })
    expect(plan.cues).toHaveLength(6)
    expect(planDuel(duel('w'), { mode: 'short', path }).duration).toBeLessThan(plan.duration / 1.5)
  })
})

describe('the golem smashes the pawn', () => {
  const smash = (from, to, color) => ({ ...meal(from, to, color), defender: { type: 'p', color: color === 'w' ? 'b' : 'w' } })

  it.each([['a1', 'a8', 'w'], ['d4', 'e4', 'b']])('head first, then the rest: %s to %s', (from, to, color) => {
    const plan = planSmash(smash(from, to, color), { reach: REACH })
    expect(smashPose(plan, 0)).toMatchObject({
      attacker: { action: 'walk', scale: 1 },
      defender: { action: 'idle', sunken: 0, flat: 0, gone: 0 },
    })
    const bonk = smashPose(plan, plan.bonkAt)
    expect(flat(bonk.attacker.position, squareToWorld(to))).toBeCloseTo(REACH)
    expect(bonk.attacker.scale).toBeCloseTo(GOLEM_GROWTH)
    expect(bonk.defender.sunken).toBe(0)
    expect(smashPose(plan, plan.slamAt).defender).toMatchObject({ sunken: 1, flat: 0 })
    expect(smashPose(plan, plan.slamAt + 0.5).defender).toMatchObject({ flat: 1, gone: 0 })
    const end = smashPose(plan, plan.duration)
    expect(flat(end.attacker.position, squareToWorld(to))).toBeCloseTo(0)
    expect(end.attacker.scale).toBeCloseTo(1)
    expect(end.defender.gone).toBe(1)
  })
})

describe('the king shoots the bishop', () => {
  it.each([['e1', 'd2', 'w'], ['e8', 'e7', 'b']])('from his own square: %s takes %s', (from, to, color) => {
    const event = {
      ...meal(from, to, color),
      attacker: { type: 'k', color },
      defender: { type: 'b', color: color === 'w' ? 'b' : 'w' },
    }
    const plan = planShooting(event)
    const moments = [plan.showAt, plan.drawAt, plan.shotAt, plan.blowAt, plan.stowAt, plan.sinkAt, plan.settleAt, plan.duration]
    expect([...moments].sort((a, b) => a - b)).toEqual(moments)
    expect(shootingPose(plan, 0)).toMatchObject({
      attacker: { action: 'idle', armed: false }, defender: { action: 'idle', sunk: 0 },
    })
    const shot = shootingPose(plan, plan.shotAt)
    expect(flat(shot.attacker.position, squareToWorld(from))).toBeCloseTo(0)
    expect(shot).toMatchObject({ attacker: { action: 'shoot', armed: true }, defender: { action: 'flourish' } })
    const end = shootingPose(plan, plan.duration)
    expect(flat(end.attacker.position, squareToWorld(to))).toBeCloseTo(0)
    expect(end).toMatchObject({ attacker: { armed: false }, defender: { sunk: 1 } })
    expect(planShooting(event, { mode: 'short' }).duration).toBeLessThan(plan.duration / 1.5)
  })
})

describe('the bishop knights the knight', () => {
  const dub = (from, to, color) => ({
    ...meal(from, to, color),
    attacker: { type: 'b', color },
    defender: { type: 'n', color: color === 'w' ? 'b' : 'w' },
  })

  it.each([['b2', 'f6', 'w'], ['e4', 'd5', 'b']])('three blows, each deeper: %s takes %s', (from, to, color) => {
    const plan = planKnighting(dub(from, to, color))
    expect(knightingPose(plan, 0)).toMatchObject({
      attacker: { action: 'walk' }, defender: { action: 'idle', driven: 0, visible: true, gone: 0 },
    })
    expect(flat(knightingPose(plan, 0).attacker.position, squareToWorld(from))).toBeCloseTo(0)
    plan.blowsAt.forEach((blow, index) => {
      const pose = knightingPose(plan, blow)
      expect(pose).toMatchObject({ attacker: { action: 'dub' }, defender: { action: 'kneel', visible: true } })
      expect(pose.defender.driven).toBeCloseTo(DRIVEN[index])
      expect(flat(pose.attacker.position, squareToWorld(to))).toBeCloseTo(DUB_DISTANCE)
    })
    const end = knightingPose(plan, plan.duration)
    expect(flat(end.attacker.position, squareToWorld(to))).toBeCloseTo(0)
    expect(end.defender).toMatchObject({ visible: false, gone: 1 })
  })

  it('never jumps, and is quicker in short mode', () => {
    const event = dub('b2', 'f6', 'w')
    const plan = planKnighting(event)
    let last = knightingPose(plan, 0)
    for (let t = 1 / 60; t <= plan.duration; t += 1 / 60) {
      const next = knightingPose(plan, t)
      expect(flat(next.attacker.position, last.attacker.position)).toBeLessThan(0.08)
      last = next
    }
    expect(planKnighting(event, { mode: 'short' }).duration).toBeLessThan(plan.duration / 1.5)
  })

  it('sounds every blow, with only one tap of metal before them', () => {
    const sounds = planKnighting(dub('b2', 'f6', 'w')).cues.map(({ sound }) => sound)
    expect(sounds).toEqual(['b_bless', 'tink', 'bonk', 'n_hurt', 'bonk', 'slam'])
  })
})
