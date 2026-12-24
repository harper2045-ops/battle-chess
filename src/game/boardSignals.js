import { colorName } from './matchAlert.js'

/** What the board and screen readers are told about the position. Presentation-only. */

const PIECE_NAMES = {
  p: 'Pawn',
  n: 'Knight',
  b: 'Bishop',
  r: 'Rook',
  q: 'Queen',
  k: 'King',
}

/** Square of the king that is in check (or mated), or null. */
export function getCheckedKingSquare(chess) {
  if (!chess.isCheck()) return null
  return chess.findPiece({ type: 'k', color: chess.turn() })[0] ?? null
}

/** Whose back rank glows: only Human vs Human needs telling whose turn it is. */
export function getTurnGlow({ mode, turn, gameOver }) {
  return mode === 'human' && !gameOver ? turn : null
}

/** One spoken line for the last move and the state it left behind. */
export function describePosition({ lastMove = null, status }) {
  if (!lastMove) return status
  const mover = `${colorName(lastMove.color)} ${PIECE_NAMES[lastMove.piece]}`
  const defender = colorName(lastMove.color === 'w' ? 'b' : 'w')
  const action = lastMove.captured
    ? `captured ${defender} ${PIECE_NAMES[lastMove.captured]} on`
    : 'moved to'
  const promotion = lastMove.promotion
    ? ` and became a ${PIECE_NAMES[lastMove.promotion]}`
    : ''
  return `${mover} ${action} ${lastMove.to.toUpperCase()}${promotion}. ${status}`
}
