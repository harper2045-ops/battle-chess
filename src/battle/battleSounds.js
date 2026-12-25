import takes from './battleSounds.json'
import voices from './battleVoices.json'

/**
 * Which recording goes with which moment of a fight. battleSounds.json is written by
 * scripts/assets/pick_sounds.py: per recording, `lead` is how many seconds into the file the
 * impact comes, so it can start that much early and land on the blow.
 */
export const BATTLE_SOUNDS = Object.freeze(Object.keys(takes))

/**
 * The fighters' cries, `<piece>_<cry>`, written by scripts/assets/pick_voices.py. Each starts
 * on its cue. Without its recording a cry stays silent.
 */
export const BATTLE_VOICES = Object.freeze(Object.keys(voices))

export const BLOW_SOUND = Object.freeze({
  p: 'spear', n: 'sword', b: 'mace', r: 'stone', q: 'spell', k: 'greatsword',
})

/** A soft thud, not clattering armour: the user found the fights too full of metal. */
export const FALL_SOUND = Object.freeze({
  p: 'drop', n: 'drop', b: 'drop', r: 'rubble', q: 'drop', k: 'drop',
})

/** Sorted by when each recording must start. `cues` are { at, sound }, `at` being the impact. */
export function scheduleCues(cues) {
  return cues
    .map(({ at, sound }) => ({ sound, startAt: Math.max(0, at - (takes[sound]?.lead ?? 0)) }))
    .sort((a, b) => a.startAt - b.startAt)
}
