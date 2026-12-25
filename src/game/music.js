import { readMuted } from './sound.js'

/**
 * Background music: one scene at a time, faded from one to the next. Browsers only allow
 * sound after a click or key press, so a refused start is tried again on the next one.
 */

export const MUSIC_STORAGE_KEY = 'battle-chess-music'

/** Files in public/audio/music. A scene with several tracks takes turns. */
export const MUSIC_SCENES = Object.freeze({
  menu: { tracks: ['menu'], volume: 0.4 },
  game: { tracks: ['play_a', 'play_b'], volume: 0.22 },
  victory: { tracks: ['victory'], volume: 0.5, once: true },
  defeat: { tracks: ['defeat'], volume: 0.5, once: true },
})

/** Share of the volume left while two pieces fight, so the blows stand out. */
const DUCKED = 0.4
const FADE_MS = 900
const STEP_MS = 50

/** Which music fits what is on the screen; null is silence. */
export function musicScene({ menuOpen, gameOver, fighting, winner, mode, playerColor }) {
  if (menuOpen) return 'menu'
  if (!gameOver || fighting) return 'game'
  if (!winner) return null
  return mode === 'bot' && winner !== playerColor ? 'defeat' : 'victory'
}

/** On by default, except for someone who had already turned all sound off. */
export function readMusicOn(storage) {
  try {
    const saved = storage?.getItem?.(MUSIC_STORAGE_KEY)
    if (saved === '1' || saved === '0') return saved === '1'
  } catch {
    // Blocked storage: fall through to the default.
  }
  return !readMuted(storage)
}

/**
 * @param {{
 *   storage?: Pick<Storage, 'getItem' | 'setItem'> | null,
 *   createAudio?: (name: string) => HTMLAudioElement,
 *   page?: Document | null,
 * }} [options]
 */
export function createMusicPlayer(options = {}) {
  const {
    storage = globalThis.localStorage ?? null,
    createAudio = (name) => new Audio(`${import.meta.env.BASE_URL}audio/music/${name}.mp3`),
    page = globalThis.document ?? null,
  } = options

  let on = readMusicOn(storage)
  let scene = null
  let ducked = false
  let timer = null
  let steppedAt = 0
  /** One per scene heard so far: { audio, index, level (0 to 1), finished }. */
  const voices = new Map()

  const audible = (name) => on && name === scene && !page?.hidden

  const start = (voice) => {
    if (!voice.audio.paused || voice.finished) return
    // Refused until the first click or key press; see retry().
    voice.audio.play()?.catch?.(() => {})
  }

  const load = (name, voice) => {
    const { tracks, once } = MUSIC_SCENES[name]
    voice.audio = createAudio(tracks[voice.index])
    voice.audio.volume = 0
    voice.audio.addEventListener('ended', () => {
      if (once) {
        voice.finished = true
        return
      }
      voice.index = (voice.index + 1) % tracks.length
      voice.level = 0
      load(name, voice)
      update()
    })
  }

  /** Moves every voice one step towards where it should be; stops itself when all are there. */
  const step = () => {
    let moving = false
    // By the clock, so a slow computer doesn't stretch the fade.
    const now = Date.now()
    const change = (now - steppedAt) / FADE_MS
    steppedAt = now
    for (const [name, voice] of voices) {
      const goal = audible(name) ? (ducked ? DUCKED : 1) : 0
      voice.level += Math.max(-change, Math.min(change, goal - voice.level))
      voice.audio.volume = MUSIC_SCENES[name].volume * voice.level
      if (voice.level !== goal) moving = true
      else if (goal === 0 && !voice.audio.paused) voice.audio.pause()
    }
    if (!moving) {
      clearInterval(timer)
      timer = null
    }
  }

  const update = () => {
    if (scene && on && !page?.hidden) {
      if (!voices.has(scene)) {
        const voice = { audio: null, index: 0, level: 0, finished: false }
        voices.set(scene, voice)
        load(scene, voice)
      }
      start(voices.get(scene))
    }
    if (voices.size && !timer) {
      steppedAt = Date.now()
      timer = setInterval(step, STEP_MS)
    }
  }

  const retry = () => {
    if (scene && audible(scene) && voices.has(scene)) start(voices.get(scene))
  }

  return {
    isOn: () => on,
    setOn(next) {
      on = Boolean(next)
      try {
        storage?.setItem?.(MUSIC_STORAGE_KEY, on ? '1' : '0')
      } catch {
        // Blocked storage: remembered until the page closes.
      }
      update()
      return on
    },
    setScene(next) {
      if (next === scene) return
      scene = next
      // A fanfare starts from the top each time.
      if (next && MUSIC_SCENES[next].once) {
        voices.get(next)?.audio.pause()
        voices.delete(next)
      }
      update()
    },
    setDucked(next) {
      if (next === ducked) return
      ducked = next
      update()
    },
    /** Listens for the first click and for the tab being hidden. Returns the undo. */
    mount() {
      page?.addEventListener('pointerdown', retry)
      page?.addEventListener('keydown', retry)
      page?.addEventListener('visibilitychange', update)
      update()
      return () => {
        page?.removeEventListener('pointerdown', retry)
        page?.removeEventListener('keydown', retry)
        page?.removeEventListener('visibilitychange', update)
        clearInterval(timer)
        timer = null
        voices.forEach(({ audio }) => audio.pause())
      }
    },
  }
}
