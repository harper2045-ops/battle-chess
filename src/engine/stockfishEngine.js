const ENGINE_URL = `${import.meta.env.BASE_URL}stockfish/stockfish-18-lite-single.js`
const ENGINE_DATA_URL = `${import.meta.env.BASE_URL}stockfish/stockfish-18-lite-single.wasm`
/** A working engine talks all the time; the first load may take a while on a slow line. */
export const SILENCE_LIMIT_MS = 60_000
/** How long the engine may still prove itself once its data file looks missing. */
export const MISSING_DATA_LIMIT_MS = 3_000

let worker = null
let activeRequest = null

function dropWorker() {
  worker?.terminate()
  worker = null
}

export function cancelStockfishMove() {
  if (!activeRequest) return

  const { reject, stopListening } = activeRequest
  stopListening()
  worker.postMessage('stop')
  dropWorker()
  activeRequest = null
  reject(new DOMException('Stockfish request cancelled', 'AbortError'))
}

/** Without its data file the engine just stays silent, so look for the file ourselves. */
async function isDataMissing() {
  try {
    const response = await fetch(ENGINE_DATA_URL, { method: 'HEAD' })
    // Some servers answer a missing file with the game's own page.
    const isPage = response.headers.get('content-type')?.includes('text/html')
    return response.status === 404 || response.status >= 500 || Boolean(isPage)
  } catch {
    return true
  }
}

/**
 * Resolves to a move. A broken engine is thrown away, so asking again starts a fresh one.
 * @param {{ skill?: number, moveTime?: number }} [limits] see game/levels.js
 */
export function getStockfishMove(fen, depth = 10, { skill = 20, moveTime } = {}) {
  return new Promise((resolve, reject) => {
    cancelStockfishMove()

    const isNew = !worker
    if (isNew) worker = new Worker(ENGINE_URL)
    const engine = worker
    let silence = null

    const stopListening = () => {
      clearTimeout(silence)
      engine.removeEventListener('message', handleMessage)
      engine.removeEventListener('error', handleError)
    }

    const fail = (reason) => {
      stopListening()
      dropWorker()
      activeRequest = null
      reject(new Error(reason))
    }

    const allowSilence = (limit) => {
      clearTimeout(silence)
      silence = setTimeout(() => fail('Stockfish did not answer'), limit)
    }

    const handleError = (event) => {
      fail(`Stockfish failed to load: ${event.message ?? 'file not found'}`)
    }

    let heard = false
    const handleMessage = (event) => {
      heard = true
      const message = String(event.data)

      if (!message.startsWith('bestmove')) {
        allowSilence(SILENCE_LIMIT_MS)
        return
      }

      stopListening()
      activeRequest = null

      const move = message.split(' ')[1]

      if (!move || move === '(none)') {
        reject(new Error('Stockfish returned no move'))
        return
      }

      resolve(move)
    }

    engine.addEventListener('message', handleMessage)
    engine.addEventListener('error', handleError)
    const request = { reject, stopListening }
    activeRequest = request
    allowSilence(SILENCE_LIMIT_MS)

    if (isNew) {
      isDataMissing().then((missing) => {
        if (missing && !heard && activeRequest === request) allowSilence(MISSING_DATA_LIMIT_MS)
      })
    }

    // Always sent: the same engine answers for every level and for hints.
    engine.postMessage(`setoption name Skill Level value ${skill}`)
    engine.postMessage(`position fen ${fen}`)
    engine.postMessage(`go depth ${depth}${moveTime ? ` movetime ${moveTime}` : ''}`)
  })
}
