import { describe, expect, it } from 'vitest'
import { Chess } from 'chess.js'
import { OPENINGS, openingMove, variedDepth } from './watchGame.js'

describe('computer vs computer', () => {
  it('knows only legal openings, written the way chess.js writes them', () => {
    for (const line of OPENINGS) {
      const chess = new Chess()
      for (const move of line) chess.move(move)
      expect(chess.history()).toEqual(line)
    }
  })

  it('follows an opening to its end, then leaves it to Stockfish', () => {
    for (const random of [() => 0, () => 0.5, () => 0.999]) {
      const played = []
      for (let move = openingMove(played, random); move; move = openingMove(played, random)) played.push(move)
      expect(OPENINGS.map(String)).toContain(String(played))
    }
    expect(openingMove(['h4'])).toBeNull()
  })

  it('looks about as far ahead as the level says', () => {
    expect(variedDepth(5, () => 0)).toBe(3)
    expect(variedDepth(5, () => 0.999)).toBe(6)
    expect(variedDepth(1, () => 0)).toBe(1)
  })
})
