import { describe, expect, it } from 'vitest'
import { isBotTurn, isComputerMove } from './player.js'

describe('bot color assignment', () => {
  it('lets the bot open as White when the player chooses Black', () => {
    expect(isBotTurn('bot', 'b', 'w')).toBe(true)
    expect(isBotTurn('bot', 'b', 'b')).toBe(false)
  })

  it('keeps the bot on Black when the player chooses White', () => {
    expect(isBotTurn('bot', 'w', 'w')).toBe(false)
    expect(isBotTurn('bot', 'w', 'b')).toBe(true)
  })

  it('never assigns a bot turn in Human vs Human mode', () => {
    expect(isBotTurn('human', 'w', 'b')).toBe(false)
  })

  it('gives the computer both sides when watching, and only its own otherwise', () => {
    for (const turn of ['w', 'b']) {
      expect(isComputerMove('watch', 'w', turn)).toBe(true)
      expect(isComputerMove('human', 'w', turn)).toBe(false)
      expect(isComputerMove('bot', 'w', turn)).toBe(turn === 'b')
    }
  })
})
