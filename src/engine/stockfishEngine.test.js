import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

class MockWorker {
  static instances = []

  constructor(url) {
    this.url = url
    this.listeners = new Set()
    this.errorListeners = new Set()
    this.messages = []
    this.terminated = false
    MockWorker.instances.push(this)
  }

  addEventListener(type, listener) {
    if (type === 'message') this.listeners.add(listener)
    if (type === 'error') this.errorListeners.add(listener)
  }

  removeEventListener(type, listener) {
    if (type === 'message') this.listeners.delete(listener)
    if (type === 'error') this.errorListeners.delete(listener)
  }

  postMessage(message) {
    this.messages.push(message)
  }

  terminate() {
    this.terminated = true
    this.listeners.clear()
  }

  crash(message) {
    for (const listener of [...this.errorListeners]) listener({ message })
  }

  emit(message) {
    for (const listener of [...this.listeners]) {
      listener({ data: message })
    }
  }
}

const answer = (status, type) => ({ status, headers: new Headers({ 'content-type': type }) })

describe('Stockfish engine', () => {
  beforeEach(() => {
    vi.resetModules()
    MockWorker.instances = []
    vi.stubGlobal('Worker', MockWorker)
    vi.stubGlobal('fetch', vi.fn(async () => answer(200, 'application/wasm')))
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('gives up at once when the engine script is missing, and a retry starts a fresh one', async () => {
    const { getStockfishMove } = await import('./stockfishEngine.js')
    const lost = getStockfishMove('fen')
    MockWorker.instances[0].crash()
    await expect(lost).rejects.toThrow('failed to load')
    expect(MockWorker.instances[0].terminated).toBe(true)

    const retried = getStockfishMove('fen')
    MockWorker.instances[1].emit('bestmove e2e4')
    await expect(retried).resolves.toBe('e2e4')
  })

  it.each([
    ['missing', async () => answer(404, 'text/plain')],
    ['answered with a web page', async () => answer(200, 'text/html')],
    ['unreachable', async () => { throw new TypeError('offline') }],
  ])('gives up quickly when the engine data is %s', async (_, reply) => {
    vi.stubGlobal('fetch', vi.fn(reply))
    const { MISSING_DATA_LIMIT_MS, getStockfishMove } = await import('./stockfishEngine.js')
    const lost = expect(getStockfishMove('fen')).rejects.toThrow('did not answer')
    await vi.advanceTimersByTimeAsync(MISSING_DATA_LIMIT_MS + 1)
    await lost
  })

  it('waits for a slow engine as long as it keeps talking, but not for ever', async () => {
    const { SILENCE_LIMIT_MS, getStockfishMove } = await import('./stockfishEngine.js')
    const slow = getStockfishMove('fen')
    const [worker] = MockWorker.instances
    for (let step = 0; step < 3; step += 1) {
      await vi.advanceTimersByTimeAsync(SILENCE_LIMIT_MS - 1)
      worker.emit('info depth 1')
    }
    worker.emit('bestmove e2e4')
    await expect(slow).resolves.toBe('e2e4')

    const dead = expect(getStockfishMove('fen')).rejects.toThrow('did not answer')
    await vi.advanceTimersByTimeAsync(SILENCE_LIMIT_MS + 1)
    await dead
  })

  it('sends the position and requested depth, then resolves a bot move', async () => {
    const { getStockfishMove } = await import('./stockfishEngine.js')
    const fen = 'start-position-fen'

    const movePromise = getStockfishMove(fen, 15)
    const worker = MockWorker.instances[0]

    expect(worker.url).toBe('/stockfish/stockfish-18-lite-single.js')
    expect(worker.messages).toEqual([
      'setoption name Skill Level value 20',
      `position fen ${fen}`,
      'go depth 15',
    ])

    worker.emit('info depth 15')
    worker.emit('bestmove e7e8q ponder a2a3')

    await expect(movePromise).resolves.toBe('e7e8q')
    expect(worker.listeners.size).toBe(0)
  })

  it('can play weaker or stop thinking after a while', async () => {
    const { getStockfishMove } = await import('./stockfishEngine.js')
    const movePromise = getStockfishMove('fen', 22, { skill: 3, moveTime: 5000 })
    const [worker] = MockWorker.instances
    expect(worker.messages).toEqual([
      'setoption name Skill Level value 3',
      'position fen fen',
      'go depth 22 movetime 5000',
    ])
    worker.emit('bestmove e2e4')
    await expect(movePromise).resolves.toBe('e2e4')
  })

  it('uses the default depth and rejects when Stockfish has no move', async () => {
    const { getStockfishMove } = await import('./stockfishEngine.js')

    const movePromise = getStockfishMove('finished-position')
    const worker = MockWorker.instances[0]

    expect(worker.messages.at(-1)).toBe('go depth 10')
    worker.emit('bestmove (none)')

    await expect(movePromise).rejects.toThrow('Stockfish returned no move')
    expect(worker.listeners.size).toBe(0)
  })

  it('cancels a pending response before history changes', async () => {
    const { cancelStockfishMove, getStockfishMove } = await import(
      './stockfishEngine.js'
    )
    const movePromise = getStockfishMove('position-before-undo')
    const staleWorker = MockWorker.instances[0]

    cancelStockfishMove()

    await expect(movePromise).rejects.toMatchObject({ name: 'AbortError' })
    expect(staleWorker.messages.at(-1)).toBe('stop')
    expect(staleWorker.terminated).toBe(true)
    expect(staleWorker.listeners.size).toBe(0)

    const currentMove = getStockfishMove('position-after-redo')
    const currentWorker = MockWorker.instances[1]
    staleWorker.emit('bestmove e7e5')
    currentWorker.emit('bestmove c7c5')

    await expect(currentMove).resolves.toBe('c7c5')
  })
})
