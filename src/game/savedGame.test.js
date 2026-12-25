import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { createHistoryController } from './history.js'
import {
  SAVED_GAME_STORAGE_KEY,
  restoreSavedGame,
  writeSavedGame,
} from './savedGame.js'

const START = new Chess().fen()

function memoryStorage() {
  const map = new Map()
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => map.set(key, String(value)),
  }
}

function play(...moves) {
  const chess = new Chess()
  for (const move of moves) chess.move(move)
  return chess
}

function reload(chess) {
  const storage = memoryStorage()
  writeSavedGame(storage, chess.history())
  const next = new Chess()
  restoreSavedGame(storage, next)
  return next
}

describe('saved game', () => {
  it('brings back the position and the moves', () => {
    const chess = play('e4', 'd5', 'exd5', 'Qxd5', 'Nc3')
    const next = reload(chess)
    expect(next.fen()).toBe(chess.fen())
    expect(next.history()).toEqual(chess.history())
  })

  it('brings back castling, en passant and promotion', () => {
    const chess = play(
      'e4', 'a6', 'e5', 'd5', 'exd6', 'Nf6', 'Nf3', 'g6', 'Be2', 'Bg7',
      'O-O', 'O-O', 'dxc7', 'Nc6', 'cxd8=N',
    )
    expect(reload(chess).fen()).toBe(chess.fen())
  })

  it('can still be undone', () => {
    const next = reload(play('e4', 'e5', 'Nf3', 'Nc6'))
    expect(createHistoryController(next).undo('bot', 'w')).toBe(2)
    expect(next.history()).toEqual(['e4', 'e5'])
  })

  it('still counts repeated positions towards a draw', () => {
    const next = reload(play('Nf3', 'Nf6', 'Ng1', 'Ng8', 'Nf3', 'Nf6', 'Ng1'))
    expect(next.isThreefoldRepetition()).toBe(false)
    next.move('Ng8')
    expect(next.isThreefoldRepetition()).toBe(true)
  })

  it('starts a fresh game when the save is missing or damaged', () => {
    for (const raw of [
      null, 'not json', 'null', '{}', '{"moves":7}', '{"moves":["e4","Ke5"]}',
    ]) {
      const storage = memoryStorage()
      if (raw !== null) storage.setItem(SAVED_GAME_STORAGE_KEY, raw)
      const chess = new Chess()
      restoreSavedGame(storage, chess)
      expect(chess.fen()).toBe(START)
      expect(chess.history()).toEqual([])
    }
  })

  it('carries on when storage is blocked', () => {
    const blocked = {
      getItem() { throw new Error('blocked') },
      setItem() { throw new Error('blocked') },
    }
    const chess = new Chess()
    expect(() => writeSavedGame(blocked, ['e4'])).not.toThrow()
    expect(() => restoreSavedGame(blocked, chess)).not.toThrow()
    expect(() => restoreSavedGame(null, chess)).not.toThrow()
    expect(chess.fen()).toBe(START)
  })
})
