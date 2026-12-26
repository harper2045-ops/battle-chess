/**
 * How well the computer plays, weakest first.
 * - depth: how many moves ahead Stockfish looks
 * - skill: Stockfish's own 0 to 20 scale; below 20 it sometimes picks a lesser move
 * - mistakes: share of moves picked at random instead
 * - moveTime: the longest it may think, in milliseconds
 */
export const LEVELS = Object.freeze({
  beginner: { label: 'Beginner', depth: 1, skill: 0, mistakes: 0.3 },
  novice: { label: 'Novice', depth: 2, skill: 2 },
  easy: { label: 'Easy', depth: 5 },
  medium: { label: 'Medium', depth: 10 },
  hard: { label: 'Hard', depth: 15 },
  master: { label: 'Master', depth: 22, moveTime: 5000 },
})

/** For a level that makes mistakes: now and then any legal move at all, otherwise null. */
export function carelessMove(level, moves, random = Math.random) {
  if (random() >= (level.mistakes ?? 0)) return null
  return moves[Math.floor(random() * moves.length)] ?? null
}
