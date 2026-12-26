import { colorName } from './matchAlert.js'
import { PIECE_NAMES } from './boardSignals.js'

/** Stockfish's answer ("g1f3") as a hint for the position it was asked about. */
export function createHint(chess, bestMove) {
  const from = bestMove.slice(0, 2)
  const to = bestMove.slice(2, 4)
  const { type, color } = chess.get(from)
  return {
    fen: chess.fen(),
    from,
    to,
    text: `Hint: move the ${colorName(color)} ${PIECE_NAMES[type]} from ${from.toUpperCase()} to ${to.toUpperCase()}.`,
  }
}
