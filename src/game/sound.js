/**
 * Game cues are made on the spot with Web Audio; fights use the recordings in
 * public/audio/battle, or a made-up blow while one is missing or still loading.
 * Mute preference persists in localStorage; presentation never affects chess.
 */

import { BATTLE_SOUNDS, BATTLE_VOICES } from '../battle/battleSounds.js'

export const SOUND_STORAGE_KEY = 'battle-chess-sound-muted'

export const SOUND_KINDS = Object.freeze({
  move: 'move',
  capture: 'capture',
  check: 'check',
  gameOver: 'gameOver',
  promotion: 'promotion',
  promoted: 'promoted',
  beam: 'beam',
  croak: 'croak',
})

/** Fetches one battle recording. */
async function defaultLoadSample(name) {
  const response = await fetch(`${import.meta.env.BASE_URL}audio/battle/${name}.mp3`)
  if (!response.ok) throw new Error(`No recording for ${name}`)
  return response.arrayBuffer()
}

export function readMuted(storage) {
  try {
    return storage?.getItem?.(SOUND_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

export function writeMuted(storage, muted) {
  try {
    storage?.setItem?.(SOUND_STORAGE_KEY, muted ? '1' : '0')
  } catch {
    // Private mode / blocked storage — preference stays in-memory only.
  }
}

/**
 * Pick the highest-priority cue for a completed ply.
 * Checkmate / draw beat check; check beats capture; else quiet move.
 */
export function resolveMoveSound({
  captured = false,
  feedback = 'normal',
  isDraw = false,
} = {}) {
  if (feedback === 'checkmate' || isDraw) return SOUND_KINDS.gameOver
  if (feedback === 'check') return SOUND_KINDS.check
  if (captured) return SOUND_KINDS.capture
  return SOUND_KINDS.move
}

function defaultCreateContext() {
  if (typeof globalThis.AudioContext === 'function') {
    return new globalThis.AudioContext()
  }
  if (typeof globalThis.webkitAudioContext === 'function') {
    return new globalThis.webkitAudioContext()
  }
  return null
}

function scheduleTone(audio, {
  frequency,
  start = 0,
  duration = 0.1,
  type = 'sine',
  gain = 0.06,
}) {
  const osc = audio.createOscillator()
  const amp = audio.createGain()
  osc.type = type
  osc.frequency.value = frequency
  const t0 = audio.currentTime + start
  amp.gain.setValueAtTime(Math.max(gain, 0.0001), t0)
  amp.gain.exponentialRampToValueAtTime(0.0001, t0 + duration)
  osc.connect(amp)
  amp.connect(audio.destination)
  osc.start(t0)
  osc.stop(t0 + duration + 0.02)
}

const RECIPES = {
  [SOUND_KINDS.move]: (audio) => {
    scheduleTone(audio, {
      frequency: 520,
      duration: 0.07,
      type: 'triangle',
      gain: 0.045,
    })
  },
  [SOUND_KINDS.capture]: (audio) => {
    scheduleTone(audio, {
      frequency: 180,
      duration: 0.11,
      type: 'sawtooth',
      gain: 0.055,
    })
    scheduleTone(audio, {
      frequency: 120,
      start: 0.05,
      duration: 0.14,
      type: 'square',
      gain: 0.035,
    })
  },
  // A bell, as in the NES version: a struck note with two fading overtones.
  [SOUND_KINDS.check]: (audio) => {
    scheduleTone(audio, { frequency: 660, duration: 1.4, gain: 0.06 })
    scheduleTone(audio, { frequency: 1822, duration: 0.7, gain: 0.025 })
    scheduleTone(audio, { frequency: 3564, duration: 0.3, gain: 0.012 })
  },
  // Soft notes climbing with the light, then a chord as the new piece appears.
  [SOUND_KINDS.promotion]: (audio) => {
    [392, 494, 587, 784].forEach((frequency, step) =>
      scheduleTone(audio, { frequency, start: step * 0.24, duration: 0.5, type: 'triangle', gain: 0.035 }))
  },
  [SOUND_KINDS.promoted]: (audio) => {
    for (const frequency of [784, 988, 1175]) scheduleTone(audio, { frequency, duration: 1.3, gain: 0.03 })
  },
  // One throb of two queens' magic pushing against each other.
  [SOUND_KINDS.beam]: (audio) => {
    scheduleTone(audio, { frequency: 110, duration: 0.6, type: 'triangle', gain: 0.05 })
    scheduleTone(audio, { frequency: 333, duration: 0.5, gain: 0.018 })
    scheduleTone(audio, { frequency: 338, duration: 0.5, gain: 0.018 })
  },
  // Rrr-bit.
  [SOUND_KINDS.croak]: (audio) => {
    for (let pulse = 0; pulse < 7; pulse += 1) {
      scheduleTone(audio, { frequency: 150 + pulse * 6, start: pulse * 0.028, duration: 0.04, type: 'square', gain: 0.035 })
    }
    for (let pulse = 0; pulse < 5; pulse += 1) {
      scheduleTone(audio, { frequency: 230 + pulse * 22, start: 0.24 + pulse * 0.024, duration: 0.035, type: 'square', gain: 0.035 })
    }
  },
  [SOUND_KINDS.gameOver]: (audio) => {
    scheduleTone(audio, {
      frequency: 392,
      duration: 0.16,
      type: 'sine',
      gain: 0.055,
    })
    scheduleTone(audio, {
      frequency: 311,
      start: 0.15,
      duration: 0.2,
      type: 'sine',
      gain: 0.05,
    })
    scheduleTone(audio, {
      frequency: 220,
      start: 0.34,
      duration: 0.32,
      type: 'triangle',
      gain: 0.045,
    })
  },
}

/**
 * @param {{
 *   storage?: Pick<Storage, 'getItem' | 'setItem'> | null,
 *   createContext?: () => (AudioContext | null),
 *   loadSample?: (name: string) => Promise<ArrayBuffer>,
 * }} [options]
 */
export function createSoundController(options = {}) {
  const {
    storage =
      typeof globalThis.localStorage !== 'undefined'
        ? globalThis.localStorage
        : null,
    createContext = defaultCreateContext,
    loadSample = defaultLoadSample,
  } = options

  let muted = readMuted(storage)
  let ctx = null
  const samples = new Map()
  let loading = null

  const ensureContext = () => {
    if (!ctx) {
      try {
        ctx = createContext()
      } catch {
        ctx = null
      }
    }
    if (ctx?.state === 'suspended') {
      // Browsers require a user gesture; resume is best-effort.
      void ctx.resume?.().catch(() => {})
    }
    return ctx
  }

  const playSample = (audio, buffer) => {
    const source = audio.createBufferSource()
    source.buffer = buffer
    // A slightly different pitch each time, so repeated blows don't sound copied.
    source.playbackRate.value = 0.96 + Math.random() * 0.08
    source.connect(audio.destination)
    source.start()
  }

  return {
    /** Loads the battle recordings, once; call it when a fight is about to start. */
    prepare() {
      if (muted) return Promise.resolve()
      const audio = ensureContext()
      if (!audio) return Promise.resolve()
      loading ??= Promise.all([...BATTLE_SOUNDS, ...BATTLE_VOICES].map(async (name) => {
        try {
          samples.set(name, await audio.decodeAudioData(await loadSample(name)))
        } catch {
          // Missing or unreadable: play() falls back to the made-up blow, or to silence for a voice.
        }
      }))
      return loading
    },
    isMuted() {
      return muted
    },
    setMuted(next) {
      muted = Boolean(next)
      writeMuted(storage, muted)
      return muted
    },
    toggleMuted() {
      return this.setMuted(!muted)
    },
    /** @param {keyof typeof SOUND_KINDS | string} kind */
    play(kind) {
      if (muted) return false
      const voice = BATTLE_VOICES.includes(kind)
      if (voice && !samples.has(kind)) return false
      const recipe = voice ? null : RECIPES[kind] ?? (BATTLE_SOUNDS.includes(kind) ? RECIPES.capture : null)
      if (!recipe && !voice) return false
      const audio = ensureContext()
      if (!audio) return false
      try {
        const sample = samples.get(kind)
        if (sample) playSample(audio, sample)
        else recipe(audio)
        return true
      } catch {
        return false
      }
    },
  }
}
