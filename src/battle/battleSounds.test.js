import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { BATTLE_SOUNDS, BATTLE_VOICES, BLOW_SOUND, FALL_SOUND, scheduleCues } from './battleSounds.js'
import takes from './battleSounds.json'
import { planBattle } from './planBattle.js'
import { planDuel, planMeal, planShooting, planSmash } from './signatures.js'

const path = { step: 0.05, offsets: Array.from({ length: 80 }, (_, index) => index * 0.01) }
const event = (attacker, defender) => ({
  attacker: { type: attacker, color: 'w' },
  defender: { type: defender, color: 'b' },
  from: 'e4',
  to: 'e5',
  defenderSquare: 'e5',
})

describe('battle sounds', () => {
  it('has a recording for every piece striking and falling', () => {
    for (const type of ['p', 'n', 'b', 'r', 'q', 'k']) {
      expect(BATTLE_SOUNDS).toContain(BLOW_SOUND[type])
      expect(BATTLE_SOUNDS).toContain(FALL_SOUND[type])
    }
    for (const name of [...BATTLE_SOUNDS, ...BATTLE_VOICES]) expect(existsSync(`public/audio/battle/${name}.mp3`), name).toBe(true)
  })

  it.each(['full', 'short', 'fastest'])('gives every fight known sounds that fall inside it (%s)', (mode) => {
    const plans = [
      planBattle(event('q', 'r'), { mode, fight: { duration: 3, hit: 2 }, path, reactions: { hit: 1, death: 2 } }),
      planMeal(event('r', 'q'), { mode, reach: 0.5 }),
      planDuel(event('n', 'n'), { mode, path }),
      planSmash(event('r', 'p'), { mode, reach: 0.5 }),
      planShooting(event('k', 'b'), { mode }),
    ]
    for (const plan of plans) {
      for (const { at, sound } of plan.cues) {
        expect(BATTLE_SOUNDS).toContain(sound)
        expect(at).toBeGreaterThan(0)
        expect(at).toBeLessThan(plan.duration)
      }
    }
  })

  it('starts each recording early by its own lead, in order', () => {
    const { lead } = takes.cut
    const schedule = scheduleCues([{ at: 5, sound: 'fall' }, { at: 2, sound: 'cut' }])
    expect(schedule.map(({ sound }) => sound)).toEqual(['cut', 'fall'])
    expect(schedule[0].startAt).toBeCloseTo(2 - lead)
  })
})
