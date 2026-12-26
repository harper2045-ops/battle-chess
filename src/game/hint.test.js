import { expect, it } from 'vitest'
import { Chess } from 'chess.js'
import { createHint } from './hint.js'

it('says which piece to move and where, without moving it', () => {
  const chess = new Chess()
  const fen = chess.fen()
  expect(createHint(chess, 'g1f3')).toEqual({
    fen,
    from: 'g1',
    to: 'f3',
    text: 'Hint: move the White Knight from G1 to F3.',
  })
  expect(chess.fen()).toBe(fen)
})
