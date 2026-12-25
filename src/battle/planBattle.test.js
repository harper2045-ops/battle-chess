import { describe, expect, it } from 'vitest'
import fightTiming from './fightTiming.json'
import { squareToWorld } from './captureAnimation.js'
import { STRIKE_DISTANCE, battlePose, planBattle, yawTowards } from './planBattle.js'

const TYPES = ['p', 'n', 'b', 'r', 'q', 'k']
const REACH = 0.8

/** A clip that walks forward evenly, stops at the blow and stays there. */
function pathFor({ duration, hit }) {
  const step = 0.05
  const offsets = []
  for (let t = 0; t <= duration + step; t += step) offsets.push(REACH * Math.min(1, t / hit))
  return { step, offsets }
}

function capture(attacker, extra = {}) {
  return {
    id: 1,
    attacker: { type: attacker, color: 'w' },
    defender: { type: 'p', color: 'b' },
    from: 'e4',
    to: 'd5',
    defenderSquare: 'd5',
    ...extra,
  }
}

function plan(event, mode = 'full') {
  const fight = fightTiming[`${event.attacker.color}_${event.attacker.type}`]
  return planBattle(event, {
    mode,
    fight,
    path: pathFor(fight),
    reactions: { hit: 1.2, death: 2.4 },
  })
}

const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2])

describe('fight on the board', () => {
  const moves = [
    { from: 'e4', to: 'd5', defenderSquare: 'd5' },
    { from: 'e4', to: 'e5', defenderSquare: 'e5' },
    { from: 'b1', to: 'c3', defenderSquare: 'c3' },
    { from: 'a1', to: 'h8', defenderSquare: 'h8' },
    { from: 'e5', to: 'd6', defenderSquare: 'd5' },
  ]

  it.each(['full', 'short', 'fastest'])('goes from square to blow to square in %s mode', (mode) => {
    for (const type of TYPES) {
      for (const move of moves) {
        const event = capture(type, move)
        const script = plan(event, mode)
        const target = squareToWorld(event.defenderSquare)

        expect(flat(battlePose(script, 0).attacker.position, squareToWorld(event.from))).toBeCloseTo(0)
        const blow = battlePose(script, script.hitAt)
        expect(flat(blow.attacker.position, target)).toBeCloseTo(STRIKE_DISTANCE[type], 3)
        expect(blow.attacker.action).toBe('fight')
        const end = battlePose(script, script.duration)
        expect(flat(end.attacker.position, squareToWorld(event.to))).toBeCloseTo(0)
        expect(end.defender.visible).toBe(false)
      }
    }
  })

  it('never jumps: both fighters move smoothly throughout', () => {
    for (const type of TYPES) {
      for (const move of moves) {
        const script = plan(capture(type, move))
        let last = battlePose(script, 0)
        for (let t = 1 / 60; t <= script.duration; t += 1 / 60) {
          const next = battlePose(script, t)
          expect(flat(next.attacker.position, last.attacker.position)).toBeLessThan(0.08)
          last = next
        }
      }
    }
  })

  it('keeps the order: walk, blow, fall, vanish, step in', () => {
    const script = plan(capture('r', { from: 'a1', to: 'a8', defenderSquare: 'a8' }))
    expect(battlePose(script, 0.1).attacker.action).toBe('walk')
    expect(script.fightAt).toBeGreaterThan(0)
    expect(script.hitAt).toBeGreaterThan(script.fightAt)
    expect(script.deathAt).toBeGreaterThan(script.hitAt)
    expect(script.sinkAt).toBeGreaterThan(script.deathAt)
    expect(script.settleAt).toBeGreaterThan(script.sinkAt)
    expect(battlePose(script, script.hitAt - 0.01).defender.action).toBe('idle')
    expect(battlePose(script, script.hitAt + 0.01).defender.action).toBe('hit')
    expect(battlePose(script, script.deathAt + 0.01).defender.action).toBe('death')
  })

  it('skips part of the walk-in when the defender is next door, but keeps the wind-up', () => {
    const near = plan(capture('p', { from: 'e4', to: 'e5', defenderSquare: 'e5' }))
    expect(near.march).toBe(0)
    expect(near.fight.hit - near.clipStart).toBeGreaterThanOrEqual(1)
  })

  it('makes the fighters face each other at the blow', () => {
    const script = plan(capture('b', { from: 'c1', to: 'g5', defenderSquare: 'g5' }))
    const { attacker, defender } = battlePose(script, script.hitAt)
    // Front is −Z at yaw 0, so the way a unit looks is (−sin, −cos).
    const look = (yaw) => [-Math.sin(yaw), -Math.cos(yaw)]
    const [ax, az] = look(attacker.yaw)
    const [dx, dz] = look(defender.yaw)
    expect(ax).toBeGreaterThan(0.5)
    expect(az).toBeLessThan(-0.5)
    expect(ax * dx + az * dz).toBeCloseTo(-1)
    expect(yawTowards([0, 0, 0], [0, 0, -1])).toBeCloseTo(0)
  })

  it('never steps back, even when the clip does', () => {
    const wobbly = { step: 0.5, offsets: [0, 0.4, 0.9, 0.8, 0.5, 0.4] }
    const script = planBattle(capture('q', { from: 'd1', to: 'd5', defenderSquare: 'd5' }), {
      fight: { duration: 2.5, hit: 1.5 }, path: wobbly, reactions: { hit: 1, death: 2 },
    })
    let furthest = 0
    for (let time = 0; time <= script.settleAt; time += 0.05) {
      const { position } = battlePose(script, time).attacker
      const walked = flat(position, script.from)
      expect(walked).toBeGreaterThanOrEqual(furthest - 1e-9)
      expect(walked).toBeLessThanOrEqual(script.gap + 1e-9)
      furthest = walked
    }
  })

  it('runs faster in the Fast and Fastest modes', () => {
    expect(plan(capture('q'), 'fastest').duration).toBeCloseTo(plan(capture('q')).duration / 3)
    expect(plan(capture('q'), 'short').duration).toBeLessThan(plan(capture('q')).duration / 1.5)
  })

  it('has a blow inside every packed fight clip', () => {
    expect(Object.keys(fightTiming)).toHaveLength(12)
    for (const { hit, duration } of Object.values(fightTiming)) {
      expect(hit).toBeGreaterThan(0)
      expect(hit).toBeLessThan(duration)
    }
  })
})
