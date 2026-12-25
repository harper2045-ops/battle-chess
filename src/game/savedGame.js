/**
 * Keep the game in progress in localStorage, so a refresh or closed tab loses nothing.
 * Only the moves are saved. chess.js replays them, so it alone decides what is legal,
 * and undo, the move list and draws by repetition carry on as before.
 */

export const SAVED_GAME_STORAGE_KEY = 'battle-chess-game'

/**
 * @param {Pick<Storage, 'setItem'> | null | undefined} storage
 * @param {string[]} moves moves in standard notation, as chess.history() gives them
 */
export function writeSavedGame(storage, moves) {
  try {
    storage?.setItem?.(SAVED_GAME_STORAGE_KEY, JSON.stringify({ moves }))
  } catch {
    // Private mode / blocked storage: the game lasts only as long as the page.
  }
}

/**
 * Replay the saved game onto a new chess.js game. A damaged save starts a fresh game.
 * @param {Pick<Storage, 'getItem'> | null | undefined} storage
 * @param {import('chess.js').Chess} chess
 */
export function restoreSavedGame(storage, chess) {
  try {
    const raw = storage?.getItem?.(SAVED_GAME_STORAGE_KEY)
    if (!raw) return
    for (const move of JSON.parse(raw).moves) chess.move(move)
  } catch {
    chess.reset()
  }
}
