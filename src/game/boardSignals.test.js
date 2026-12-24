import { describe, expect, it } from 'vitest'
import { Chess } from 'chess.js'
import {
  describePosition,
  getCheckedKingSquare,
  getTurnGlow,
} from './boardSignals.js'

describe('checked king', () => {
  it('finds the king under attack, and none in a quiet position', () => {
    const chess = new Chess()
    expect(getCheckedKingSquare(chess)).toBeNull()
    for (const move of ['e4', 'f5', 'Qh5+']) chess.move(move)
    expect(getCheckedKingSquare(chess)).toBe('e8')
  })

  it('still marks the king when it is mate', () => {
    const chess = new Chess()
    for (const move of ['f3', 'e5', 'g4', 'Qh4#']) chess.move(move)
    expect(getCheckedKingSquare(chess)).toBe('e1')
  })
})

describe('turn glow', () => {
  it('shows only in an unfinished Human vs Human game', () => {
    expect(getTurnGlow({ mode: 'human', turn: 'b', gameOver: false })).toBe('b')
    expect(getTurnGlow({ mode: 'bot', turn: 'b', gameOver: false })).toBeNull()
    expect(getTurnGlow({ mode: 'human', turn: 'b', gameOver: true })).toBeNull()
  })
})

describe('spoken position', () => {
  it('describes moves, captures and promotions', () => {
    const status = 'Black to move'
    expect(describePosition({ status })).toBe('Black to move')
    expect(describePosition({
      status,
      lastMove: { color: 'w', piece: 'n', to: 'f3' },
    })).toBe('White Knight moved to F3. Black to move')
    expect(describePosition({
      status,
      lastMove: { color: 'w', piece: 'p', captured: 'r', promotion: 'q', to: 'h8' },
    })).toBe('White Pawn captured Black Rook on H8 and became a Queen. Black to move')
  })
})
