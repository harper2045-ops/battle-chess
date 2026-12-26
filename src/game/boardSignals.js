import { colorName } from './matchAlert.js'

/** What the board and screen readers are told about the position. Presentation-only. */

export const PIECE_NAMES = {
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

/**
 * Checkmate as one last capture, the way the 1988 game ends: the piece giving check
 * walks up and defeats the king. Shaped like a capture event; chess.js never sees it.
 */
export function getMateEvent(chess, lastMove) {
  if (!chess.isCheckmate()) return null
  const loser = chess.turn()
  const winner = loser === 'w' ? 'b' : 'w'
  const king = getCheckedKingSquare(chess)
  const checkers = chess.attackers(king, winner)
  const from = checkers.includes(lastMove?.to) ? lastMove.to : checkers[0]
  return {
    id: `mate-${chess.fen()}`,
    type: 'mate',
    attacker: { type: chess.get(from).type, color: winner },
    defender: { type: 'k', color: loser },
    from,
    to: king,
    defenderSquare: king,
  }
}

/** The board as it looks after that last fight: winner on the king's square. */
export function boardAfterMate(board, mate) {
  return board.map((row) => row.map((cell) => {
    if (cell.square === mate.from) return { ...cell, piece: null }
    if (cell.square === mate.to) return { ...cell, piece: { ...mate.attacker } }
    return cell
  }))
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
