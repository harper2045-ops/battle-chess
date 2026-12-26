export function isBotTurn(mode, playerColor, turn) {
  return mode === 'bot' && turn !== playerColor
}

/** Whether Stockfish picks this move: in 'watch' mode it plays both sides. */
export function isComputerMove(mode, playerColor, turn) {
  return mode === 'watch' || isBotTurn(mode, playerColor, turn)
}
