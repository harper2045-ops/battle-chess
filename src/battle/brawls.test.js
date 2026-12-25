import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { brawlPose, hasBrawl, planBrawl } from './brawls.js'
import { BATTLE_SOUNDS, BATTLE_VOICES } from './battleSounds.js'
import timing from './brawlTiming.json'
import { squareToWorld } from './captureAnimation.js'
import { signatureFor } from './signatures.js'

const capture = (attacker, defender = 'b', from = 'd3', to = 'e5') => ({
  attacker: { type: attacker, color: 'w' },
  defender: { type: defender, color: 'b' },
  from,
  to,
  defenderSquare: to,
})
const apart = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2])

function clipNames(unit) {
  const file = readFileSync(new URL(`../../public/models/armies/${unit}.glb`, import.meta.url))
  const json = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString())
  return json.animations.map(({ name }) => name)
}

describe('brawls', () => {
  it('finds both clips in the models for every capture and checkmate', () => {
    for (const color of 'wb') {
      for (const loser of 'pnbrqk') {
        const clips = clipNames(`${color}_${loser}`)
        for (const winner of 'pnbrk') {
          const event = capture(winner, loser)
          if (signatureFor(event) || (winner === 'k' && loser === 'k')) continue
          expect(clips, `${color}_${loser}`).toContain(planBrawl(event).victimClip)
        }
        if (loser !== 'q') expect(clips).toContain('brawl')
      }
    }
  })

  it('gives everyone but the queen a story', () => {
    expect([...'pnbrqk'].filter((type) => hasBrawl(capture(type)))).toEqual([...'pnbrk'])
    expect(() => planBrawl(capture('q'))).toThrow()
    expect(() => planBrawl(capture('p'), { mode: 'off' })).toThrow()
  })

  it.each([...'pnbrk'])('walks up, fights at arm’s length and takes the square (%s)', (type) => {
    const plan = planBrawl(capture(type))
    const start = brawlPose(plan, 0)
    expect(start.attacker.action).toBe('walk')
    expect(start.defender.action).toBe('idle')
    expect(apart(start.attacker.position, squareToWorld('d3'))).toBeCloseTo(0)

    const fight = brawlPose(plan, plan.brawlAt + 0.1)
    expect(fight.attacker.action).toBe('brawl')
    expect(fight.defender.action).toBe(`vs_${type}`)
    expect(apart(fight.attacker.position, plan.target)).toBeCloseTo(timing[type].distance)

    const end = brawlPose(plan, plan.duration)
    expect(apart(end.attacker.position, squareToWorld('e5'))).toBeCloseTo(0)
    expect(end.attacker.yaw).toBeCloseTo(0)
    expect(end.defender.sunk).toBe(1)
  })

  it('never steps back or past the square', () => {
    const plan = planBrawl(capture('k', 'p', 'e4', 'e5'))
    let furthest = 0
    for (let t = 0; t <= plan.duration; t += 0.05) {
      const walked = apart(brawlPose(plan, t).attacker.position, plan.from)
      expect(walked).toBeGreaterThanOrEqual(furthest - 1e-9)
      furthest = walked
    }
    expect(furthest).toBeLessThanOrEqual(1 + 1e-9)
  })

  it('clears the loser away before the winner steps onto the square', () => {
    const plan = planBrawl(capture('n', 'p'))
    expect(brawlPose(plan, plan.settleAt).defender.sunk).toBeCloseTo(1)
  })

  it('plays known sounds inside the fight, and golems fall like rubble', () => {
    for (const type of 'pnbrk') {
      const plan = planBrawl(capture(type, 'r'), { mode: 'short' })
      expect(plan.cues.map(({ sound }) => sound)).toContain('rubble')
      for (const { at, sound } of plan.cues) {
        expect([...BATTLE_SOUNDS, ...BATTLE_VOICES]).toContain(sound)
        expect(at).toBeGreaterThan(plan.brawlAt)
        expect(at).toBeLessThan(plan.settleAt)
      }
    }
  })

  it('gives each fighter its own voice', () => {
    const sounds = planBrawl(capture('p', 'q')).cues.map(({ sound }) => sound)
    expect(sounds).toContain('q_laugh')
    expect(sounds).toContain('q_hurt')
  })

  it('goes easy on the clanking', () => {
    for (const type of 'pnbrk') {
      const metal = planBrawl(capture(type)).cues.filter(({ sound }) => ['clash', 'tink'].includes(sound))
      expect(metal.length, type).toBeLessThanOrEqual(1)
    }
  })

  it('keeps it to two cries a fight', () => {
    for (const type of 'pnbrk') {
      const cries = planBrawl(capture(type)).cues.filter(({ sound }) => BATTLE_VOICES.includes(sound))
      expect(cries, type).toHaveLength(2)
    }
  })

  it('runs faster in Fast and Fastest', () => {
    expect(planBrawl(capture('r'), { mode: 'fastest' }).duration).toBeLessThan(planBrawl(capture('r')).duration / 2.9)
    expect(planBrawl(capture('r'), { mode: 'short' }).duration).toBeLessThan(planBrawl(capture('r')).duration / 1.7)
  })
})
