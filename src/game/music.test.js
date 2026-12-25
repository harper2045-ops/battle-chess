import { existsSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MUSIC_SCENES, MUSIC_STORAGE_KEY, createMusicPlayer, musicScene, readMusicOn } from './music.js'
import { SOUND_STORAGE_KEY } from './sound.js'

function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial))
  return { getItem: (key) => map.get(key) ?? null, setItem: (key, value) => map.set(key, value) }
}

function setUp({ storage = memoryStorage(), refuse = false } = {}) {
  const made = []
  const page = Object.assign(new EventTarget(), { hidden: false })
  const world = { made, page, refuse }
  world.player = createMusicPlayer({
    storage,
    page,
    createAudio(name) {
      const audio = Object.assign(new EventTarget(), {
        name,
        paused: true,
        volume: 1,
        play() {
          if (world.refuse) return Promise.reject(new Error('NotAllowedError'))
          audio.paused = false
          return Promise.resolve()
        },
        pause() { audio.paused = true },
      })
      made.push(audio)
      return audio
    },
  })
  world.playing = () => made.filter((audio) => !audio.paused).map((audio) => audio.name)
  return world
}

describe('musicScene', () => {
  const board = { menuOpen: false, gameOver: false, fighting: false, winner: null, mode: 'human', playerColor: 'w' }

  it('follows the screen', () => {
    expect(musicScene(board)).toBe('game')
    expect(musicScene({ ...board, menuOpen: true, gameOver: true, winner: 'w' })).toBe('menu')
    expect(musicScene({ ...board, gameOver: true, winner: 'b' })).toBe('victory')
    expect(musicScene({ ...board, gameOver: true, fighting: true, winner: 'b' })).toBe('game')
    expect(musicScene({ ...board, gameOver: true })).toBe(null)
  })

  it('is a defeat only when the computer wins', () => {
    const over = { ...board, gameOver: true, mode: 'bot', playerColor: 'b' }
    expect(musicScene({ ...over, winner: 'w' })).toBe('defeat')
    expect(musicScene({ ...over, winner: 'b' })).toBe('victory')
  })
})

describe('music player', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('has a file for every track', () => {
    for (const { tracks } of Object.values(MUSIC_SCENES)) {
      for (const name of tracks) expect(existsSync(`public/audio/music/${name}.mp3`), name).toBe(true)
    }
  })

  it('is on unless switched off, or unless all sound already was', () => {
    expect(readMusicOn(memoryStorage())).toBe(true)
    expect(readMusicOn(memoryStorage({ [SOUND_STORAGE_KEY]: '1' }))).toBe(false)
    expect(readMusicOn(memoryStorage({ [SOUND_STORAGE_KEY]: '1', [MUSIC_STORAGE_KEY]: '1' }))).toBe(true)
  })

  it('fades one scene out and the next in, and picks up where it left off', () => {
    const { player, made, playing } = setUp()
    player.setScene('game')
    expect(made[0].volume).toBe(0)
    vi.advanceTimersByTime(1200)
    expect(made[0].volume).toBeCloseTo(MUSIC_SCENES.game.volume)
    player.setScene('menu')
    vi.advanceTimersByTime(1200)
    expect(playing()).toEqual(['menu'])
    player.setScene('game')
    vi.advanceTimersByTime(1200)
    expect(playing()).toEqual(['play_a'])
    expect(made).toHaveLength(2)
  })

  it('takes turns between the two tracks of a game', () => {
    const { player, made, playing } = setUp()
    player.setScene('game')
    vi.advanceTimersByTime(1200)
    made[0].paused = true
    made[0].dispatchEvent(new Event('ended'))
    vi.advanceTimersByTime(1200)
    expect(playing()).toEqual(['play_b'])
    expect(made[1].volume).toBeCloseTo(MUSIC_SCENES.game.volume)
  })

  it('starts at the first click when the browser refused, and stops when switched off', () => {
    const world = setUp({ refuse: true })
    const unmount = world.player.mount()
    world.player.setScene('game')
    expect(world.playing()).toEqual([])
    world.refuse = false
    world.page.dispatchEvent(new Event('pointerdown'))
    expect(world.playing()).toEqual(['play_a'])
    world.player.setOn(false)
    vi.advanceTimersByTime(1200)
    expect(world.playing()).toEqual([])
    world.page.dispatchEvent(new Event('pointerdown'))
    expect(world.playing()).toEqual([])
    unmount()
  })

  it('plays a fanfare once, and softens during a fight', () => {
    const { player, made, page, playing } = setUp()
    player.mount()
    player.setScene('victory')
    made[0].paused = true
    made[0].dispatchEvent(new Event('ended'))
    page.dispatchEvent(new Event('pointerdown'))
    expect(playing()).toEqual([])
    player.setScene('game')
    player.setDucked(true)
    vi.advanceTimersByTime(1200)
    expect(made[1].volume).toBeLessThan(MUSIC_SCENES.game.volume / 2)
  })
})
