import { describe, expect, it } from 'vitest'
import { LEVELS, carelessMove } from './levels.js'

describe('computer levels', () => {
  it('get stronger one by one, with the original three unchanged', () => {
    const depths = Object.values(LEVELS).map(({ depth }) => depth)
    expect(depths).toEqual([...depths].sort((a, b) => a - b))
    expect(LEVELS).toMatchObject({ easy: { depth: 5 }, medium: { depth: 10 }, hard: { depth: 15 } })
  })

  it('lets only the beginner play careless moves, and only sometimes', () => {
    const moves = ['e4', 'd4']
    expect(carelessMove(LEVELS.beginner, moves, () => 0)).toBe('e4')
    expect(carelessMove(LEVELS.beginner, moves, () => 0.5)).toBeNull()
    for (const [name, level] of Object.entries(LEVELS)) {
      if (name !== 'beginner') expect(carelessMove(level, moves, () => 0)).toBeNull()
    }
  })
})
