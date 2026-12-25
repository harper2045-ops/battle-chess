import { describe, expect, it } from 'vitest'
import { Chess } from 'chess.js'
import { getOrientedBoard } from './board.js'
import {
  boardAfterMate,
  describePosition,
  getCheckedKingSquare,
  getMateEvent,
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

describe('the last fight', () => {
  it('sends the mating piece to the king and leaves chess alone', () => {
    const chess = new Chess()
    for (const move of ['f3', 'e5', 'g4', 'Qh4#']) chess.move(move)
    const fen = chess.fen()
    const mate = getMateEvent(chess, { from: 'd8', to: 'h4' })
    expect(mate).toMatchObject({
      attacker: { type: 'q', color: 'b' },
      defender: { type: 'k', color: 'w' },
      from: 'h4',
      to: 'e1',
      defenderSquare: 'e1',
    })
    const shown = boardAfterMate(getOrientedBoard(chess.board(), 'w'), mate).flat()
    expect(shown.find((cell) => cell.square === 'e1').piece).toEqual({ type: 'q', color: 'b' })
    expect(shown.find((cell) => cell.square === 'h4').piece).toBeNull()
    expect(chess.fen()).toBe(fen)
  })

  it('uses the piece giving check when the last move only uncovered it', () => {
    const chess = new Chess('6rk/6pp/8/6N1/8/8/8/K6R w - - 0 1')
    chess.move('Nf7#')
    expect(getMateEvent(chess, { to: 'f7' }).from).toBe('f7')
    expect(getMateEvent(chess, { to: 'a1' }).from).toBe('f7')
    expect(getMateEvent(new Chess(), null)).toBeNull()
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
