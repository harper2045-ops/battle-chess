import { LEVELS } from './levels.js'

/** Human-readable Stockfish difficulty for UI copy. */
export function formatDifficultyLabel(difficulty) {
  return LEVELS[difficulty]?.label ?? 'Medium'
}

/**
 * Live status string shown while Stockfish is choosing a move.
 * Keeps the chess status line free for turn / check / mate.
 */
export function formatBotThinkingLabel(difficulty) {
  return `Bot thinking (${formatDifficultyLabel(difficulty)})…`
}
