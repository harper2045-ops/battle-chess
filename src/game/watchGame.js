/**
 * Computer vs Computer. Stockfish answers the same position the same way every time, so
 * left alone it would play one game for ever: a random known opening and a slightly
 * varying search depth make each game different. chess.js still judges every move.
 */

export const OPENINGS = Object.freeze([
  'e4 e5 Nf3 Nc6 Bb5 a6', // Ruy Lopez
  'e4 e5 Nf3 Nc6 Bc4 Bc5', // Italian Game
  'e4 e5 Nf3 Nc6 d4 exd4 Nxd4', // Scotch Game
  'e4 e5 f4 exf4 Nf3 g5', // King's Gambit
  'e4 e5 Nc3 Nf6 f4 d5', // Vienna Gambit
  'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6', // Sicilian Defence
  'e4 c5 d4 cxd4 c3 dxc3 Nxc3', // Smith-Morra Gambit
  'e4 e6 d4 d5 Nc3 Bb4', // French Defence
  'e4 c6 d4 d5 Nc3 dxe4 Nxe4', // Caro-Kann Defence
  'e4 d5 exd5 Qxd5 Nc3 Qa5', // Scandinavian Defence
  'd4 d5 c4 dxc4 Nf3 Nf6', // Queen's Gambit
  'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6', // King's Indian Defence
  'd4 f5 g3 Nf6 Bg2 e6', // Dutch Defence
  'c4 e5 Nc3 Nf6 g3 d5 cxd5 Nxd5', // English Opening
].map((line) => Object.freeze(line.split(' '))))

const pick = (list, random) => list[Math.floor(random() * list.length)]

/** The next move of a known opening that began like this game, or null once out of them. */
export function openingMove(played, random = Math.random) {
  const lines = OPENINGS.filter((line) =>
    line.length > played.length && played.every((move, index) => move === line[index]))
  return lines.length ? pick(lines, random)[played.length] : null
}

/** How far ahead Stockfish looks for this one move. */
export function variedDepth(depth, random = Math.random) {
  return Math.max(1, depth + pick([-2, -1, 0, 1], random))
}
