import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { Chess } from 'chess.js'
import {
  createCaptureEvent,
  createQuietMoveEvent,
  getPositionFeedback,
} from './battle/battleEvents.js'
import { ChessBoard3D } from './components/ChessBoard3D.jsx'
import {
  cancelStockfishMove,
  getStockfishMove,
} from './engine/stockfishEngine.js'
import {
  createBotRequestGuard,
  createHistoryController,
} from './game/history.js'
import { getOrientedBoard } from './game/board.js'
import {
  boardAfterMate,
  describePosition,
  getCheckedKingSquare,
  getMateEvent,
  getTurnGlow,
} from './game/boardSignals.js'
import { getLastMove } from './game/lastMove.js'
import { copyPgn, createPgnFilename, getGamePgn } from './game/pgn.js'
import { isBotTurn, isComputerMove } from './game/player.js'
import { createHint } from './game/hint.js'
import { LEVELS, carelessMove } from './game/levels.js'
import { openingMove, variedDepth } from './game/watchGame.js'
import { createClockController } from './game/clock.js'
import { useGameClock } from './hooks/useGameClock.js'
import { useMusic } from './hooks/useMusic.js'
import { musicScene, readMusicOn } from './game/music.js'
import { BotFailedCard } from './components/BotFailedCard.jsx'
import { EndCard } from './components/EndCard.jsx'
import { GameMenu, MenuButton } from './components/GameMenu.jsx'
import { formatMatchStatus, getMatchAlert, getWinner } from './game/matchAlert.js'
import { PromotionPicker } from './components/PromotionPicker.jsx'
import { isCrowning } from './battle/crowning.js'
import { getPromotionOptions } from './game/promotion.js'
import { clearedPresentationState } from './game/presentation.js'
import { createPresentationGate } from './game/presentationGate.js'
import {
  resolveKeyboardShortcut,
  shortcutHintLabel,
  SHORTCUT_ACTIONS,
} from './game/keyboardShortcuts.js'
import {
  SOUND_KINDS,
  createSoundController,
  resolveMoveSound,
} from './game/sound.js'
import {
  defaultSettingsStorage,
  readSettings,
  writeSettings,
} from './game/settings.js'
import { restoreSavedGame, writeSavedGame } from './game/savedGame.js'
import './play-screen.css'

const HINT_DEPTH = 15

/** How long the board shows a finished fight or move before the bot replies. */
const BOT_REPLY_PAUSE_MS = 300

export default function App() {
  const settingsStorage = useMemo(() => defaultSettingsStorage(), [])
  const initialSettings = useMemo(
    () => readSettings(
      settingsStorage,
      globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
    ),
    [settingsStorage],
  )
  const chess = useMemo(() => {
    const game = new Chess()
    restoreSavedGame(settingsStorage, game)
    return game
  }, [settingsStorage])
  const historyController = useMemo(
    () => createHistoryController(chess),
    [chess],
  )
  const botRequestGuard = useMemo(() => createBotRequestGuard(), [])
  const clockController = useMemo(() => createClockController(), [])
  const presentationGate = useMemo(() => createPresentationGate(), [])
  const botTimer = useRef(null)
  const modeRef = useRef(initialSettings.mode)
  const playerColorRef = useRef(initialSettings.playerColor)
  const battleId = useRef(0)
  const [, refresh] = useState(0)
  const [difficulty, setDifficulty] = useState(initialSettings.difficulty)
  const [battleMode, setBattleMode] = useState(initialSettings.battles)
  const [selected, setSelected] = useState(null)
  const [legalMoves, setLegalMoves] = useState([])
  const [mode, setMode] = useState(initialSettings.mode)
  const [orientation, setOrientation] = useState(initialSettings.playerColor)
  const [playerColor, setPlayerColor] = useState(initialSettings.playerColor)
  const [thinking, setThinking] = useState(false)
  const [botFailed, setBotFailed] = useState(false)
  const [hint, setHint] = useState(null)
  const [hintFailed, setHintFailed] = useState(false)
  const [activeCapture, setActiveCapture] = useState(null)
  const [activeMove, setActiveMove] = useState(null)
  const [copyStatus, setCopyStatus] = useState('')
  const [menuOpen, setMenuOpen] = useState(false)
  // The mated position whose last fight has been shown, so it plays once.
  // A game that was already over when the page opened goes straight to its end card.
  const [foughtFen, setFoughtFen] = useState(() =>
    chess.isCheckmate() ? chess.fen() : null,
  )
  const [pendingPromotion, setPendingPromotion] = useState(null)
  const soundController = useMemo(() => createSoundController(), [])
  const [soundMuted, setSoundMuted] = useState(() => soundController.isMuted())

  const clearSelection = useCallback(() => {
    setSelected(null)
    setLegalMoves([])
  }, [])

  // With music on, a win or loss has its own piece instead of the short game-over cue.
  const playCue = useCallback((cue) => {
    if (cue === SOUND_KINDS.gameOver && !chess.isDraw() && readMusicOn(globalThis.localStorage ?? null)) return
    soundController.play(cue)
  }, [chess, soundController])

  // Check bell or game-over cue held back until the fight is over.
  const laterCue = useRef(null)
  const playLaterCue = useCallback(() => {
    if (laterCue.current) playCue(laterCue.current)
    laterCue.current = null
  }, [playCue])
  const playBlow = useCallback(
    (kind = SOUND_KINDS.capture) => soundController.play(kind),
    [soundController],
  )

  // Shared reset for selection + in-flight battle/move presentation so
  // undo/reset/mode changes/timeout never leave desynced animated pieces.
  const clearPresentationState = useCallback(() => {
    const cleared = clearedPresentationState()
    setSelected(cleared.selected)
    setLegalMoves(cleared.legalMoves)
    setActiveCapture(cleared.activeCapture)
    setActiveMove(cleared.activeMove)
    setCopyStatus(cleared.copyStatus)
    setThinking(cleared.thinking)
    setBotFailed(false)
    setHint(null)
    setHintFailed(false)
    setPendingPromotion(null)
    laterCue.current = null
    presentationGate.clear()
  }, [presentationGate])

  const persistSettings = useCallback(
    (patch = {}) => {
      writeSettings(settingsStorage, {
        mode: modeRef.current,
        difficulty,
        playerColor: playerColorRef.current,
        battles: battleMode,
        ...patch,
      })
    },
    [battleMode, difficulty, settingsStorage],
  )

  const invalidateBotMove = useCallback(() => {
    botRequestGuard.invalidate()
    clearTimeout(botTimer.current)
    botTimer.current = null
    cancelStockfishMove()
  }, [botRequestGuard])

  const onClockTimeout = useCallback(() => {
    invalidateBotMove()
    clearPresentationState()
    playCue(SOUND_KINDS.gameOver)
  }, [clearPresentationState, invalidateBotMove, playCue])

  const {
    matchResult,
    refreshClock,
    resetClock: resetGameClock,
    clearMatchResult,
    setClockState,
  } = useGameClock(clockController, { onTimeout: onClockTimeout })

  const board = getOrientedBoard(chess.board(), orientation)
  const verboseHistory = chess.history({ verbose: true })
  const lastMove = getLastMove(verboseHistory)
  const history = chess.history()
  const feedback = getPositionFeedback(chess)
  const movesPlayed = history.join(' ')

  // Every move, undo and new game is saved at once, so a refresh loses nothing.
  useEffect(() => {
    writeSavedGame(settingsStorage, chess.history())
  }, [chess, movesPlayed, settingsStorage])

  const matchFeedback = matchResult ? 'timeout' : feedback

  useEffect(
    () => () => {
      botRequestGuard.invalidate()
      clearTimeout(botTimer.current)
      cancelStockfishMove()
    },
    [botRequestGuard],
  )

  // Keep latest handlers without re-binding the window listener every render.
  const shortcutHandlersRef = useRef({
    undo: () => {},
    redo: () => {},
    flip: () => {},
    hint: () => {},
    clearSelection: () => {},
    hasSelection: false,
    modalOpen: false,
  })

  useEffect(() => {
    const onKeyDown = (event) => {
      const handlers = shortcutHandlersRef.current
      const action = resolveKeyboardShortcut(event, {
        hasSelection: handlers.hasSelection,
        modalOpen: handlers.modalOpen,
        root: document,
      })
      if (!action) return

      event.preventDefault()
      if (action === SHORTCUT_ACTIONS.undo) handlers.undo()
      else if (action === SHORTCUT_ACTIONS.redo) handlers.redo()
      else if (action === SHORTCUT_ACTIONS.flip) handlers.flip()
      else if (action === SHORTCUT_ACTIONS.hint) handlers.hint()
      else if (action === SHORTCUT_ACTIONS.clearSelection) {
        handlers.clearSelection()
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const updateScreen = () => {
    refresh((number) => number + 1)
  }

  // Timed games are off the play screen until time has a quiet place to show
  // (design doc), so every game is untimed. The clock code itself is unchanged.
  const resetClock = () => {
    resetGameClock('untimed')
  }

  const recordMove = (move) => {
    historyController.recordMove()
    setCopyStatus('')

    const nextClockState = clockController.completeMove(
      move.color,
      chess.turn(),
      chess.isGameOver(),
    )

    const id = ++battleId.current
    presentationGate.begin(id)
    // Nobody's time runs while the pieces are moving or fighting.
    setClockState(
      nextClockState.timedOutColor ? nextClockState : clockController.pause(),
    )

    const capture = createCaptureEvent(move, id)
    if (capture) {
      setActiveCapture(capture)
      setActiveMove(null)
    } else {
      const quiet = createQuietMoveEvent(move, id)
      setActiveCapture(null)
      setActiveMove(quiet)
    }

    const cue = resolveMoveSound({
      captured: Boolean(move.captured),
      feedback: getPositionFeedback(chess),
      isDraw: chess.isDraw(),
    })
    const fightComes = fightsOn && (capture || chess.isCheckmate())
    if (fightComes) soundController.prepare()
    // With a fight on the board, the blow makes its own sound and the rest waits for it.
    // A check by a promoted pawn waits until he has changed.
    const waits = fightComes || (isCrowning(move, fightsOn) && cue !== SOUND_KINDS.move)
    laterCue.current = waits && cue !== SOUND_KINDS.capture ? cue : null
    if (!waits) playCue(cue)

    updateScreen()
  }

  const selectPiece = (square) => {
    const piece = chess.get(square)

    if (!piece || piece.color !== chess.turn()) return

    setSelected(square)
    setLegalMoves(
      chess.moves({ square, verbose: true }).map((move) => move.to),
    )
  }

  const makeBotMove = async (requestVersion) => {
    if (
      !botRequestGuard.isCurrent(requestVersion) ||
      !isComputerMove(
        modeRef.current,
        playerColorRef.current,
        chess.turn(),
      ) ||
      chess.isGameOver()
    ) {
      return
    }

    setThinking(true)

    try {
      const watching = modeRef.current === 'watch'
      const level = LEVELS[difficulty]
      // Moves chosen without Stockfish: a known opening, or a beginner's careless one.
      const ownMove = (watching && openingMove(chess.history())) ||
        carelessMove(level, chess.moves())
      const bestMove = ownMove ?? await getStockfishMove(
        chess.fen(),
        watching ? variedDepth(level.depth) : level.depth,
        level,
      )

      // The bot thinks during the player's move or fight, but never cuts it short.
      if (presentationGate.isBusy()) {
        await presentationGate.whenIdle()
        await new Promise((resolve) => setTimeout(resolve, BOT_REPLY_PAUSE_MS))
      }

      const currentClock = refreshClock()
      if (
        currentClock.timedOutColor ||
        !botRequestGuard.isCurrent(requestVersion)
      ) {
        return
      }

      const result = chess.move(ownMove ?? {
        from: bestMove.slice(0, 2),
        to: bestMove.slice(2, 4),
        promotion: bestMove.length > 4 ? bestMove[4] : 'q',
      })

      if (result) recordMove(result)
    } catch (error) {
      if (botRequestGuard.isCurrent(requestVersion)) {
        console.error('Stockfish error:', error)
        setBotFailed(true)
      }
    } finally {
      if (botRequestGuard.isCurrent(requestVersion)) setThinking(false)
    }
  }

  const scheduleBotMove = () => {
    const requestVersion = botRequestGuard.capture()
    botTimer.current = setTimeout(
      () => makeBotMove(requestVersion),
      100,
    )
  }

  const retryBotMove = () => {
    setBotFailed(false)
    if (mode !== 'watch') scheduleBotMove()
  }

  // Computer vs Computer: every new position asks for the next move, unless the menu is open.
  const watchedFen = chess.isGameOver() ? null : chess.fen()
  useEffect(() => {
    if (mode !== 'watch' || !watchedFen || menuOpen || botFailed) return undefined
    scheduleBotMove()
    return () => {
      // A change of mode has already cancelled this move, and may have asked for a new one.
      if (modeRef.current === 'watch') invalidateBotMove()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one request per position
  }, [mode, watchedFen, menuOpen, botFailed])

  // After a reload it may be the bot's turn: a new game as Black, or a saved one.
  useEffect(() => {
    if (
      isBotTurn(
        modeRef.current,
        playerColorRef.current,
        chess.turn(),
      )
    ) {
      scheduleBotMove()
    }
    // Mount-only: prefs already applied from localStorage above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const commitPlayerMove = (from, to, promotion) => {
    try {
      const move = chess.move({
        from,
        to,
        ...(promotion ? { promotion } : {}),
      })

      if (!move) {
        clearSelection()
        setPendingPromotion(null)
        return
      }

      clearSelection()
      setPendingPromotion(null)
      recordMove(move)

      if (
        isBotTurn(mode, playerColor, chess.turn()) &&
        !chess.isGameOver()
      ) {
        scheduleBotMove()
      }
    } catch (error) {
      console.warn(error)
      clearSelection()
      setPendingPromotion(null)
    }
  }

  const handleClick = (square) => {
    if (
      thinking ||
      mode === 'watch' ||
      chess.isGameOver() ||
      matchResult ||
      pendingPromotion
    ) {
      return
    }

    if (refreshClock().timedOutColor) return

    const piece = chess.get(square)

    if (!selected) {
      if (isBotTurn(mode, playerColor, chess.turn())) return
      selectPiece(square)
      return
    }

    if (piece && piece.color === chess.turn() && square !== selected) {
      selectPiece(square)
      return
    }

    const promotionOptions = getPromotionOptions(chess, selected, square)
    if (promotionOptions) {
      setPendingPromotion({
        from: selected,
        to: square,
        color: chess.turn(),
        options: promotionOptions,
      })
      return
    }

    commitPlayerMove(selected, square)
  }

  const choosePromotion = (promotion) => {
    if (!pendingPromotion) return
    commitPlayerMove(
      pendingPromotion.from,
      pendingPromotion.to,
      promotion,
    )
  }

  const cancelPromotion = () => {
    if (!pendingPromotion) return
    const from = pendingPromotion.from
    setPendingPromotion(null)
    selectPiece(from)
  }

  const resetGame = () => {
    invalidateBotMove()
    chess.reset()
    historyController.clear()
    clearPresentationState()
    resetClock()
    updateScreen()

    if (
      isBotTurn(
        modeRef.current,
        playerColorRef.current,
        chess.turn(),
      )
    ) {
      scheduleBotMove()
    }
  }

  const changeMode = (newMode) => {
    invalidateBotMove()
    chess.reset()
    historyController.clear()
    modeRef.current = newMode
    setMode(newMode)
    persistSettings({ mode: newMode })
    clearPresentationState()
    resetClock()
    updateScreen()

    if (isBotTurn(newMode, playerColorRef.current, chess.turn())) {
      scheduleBotMove()
    }
  }

  const changePlayerColor = (color) => {
    invalidateBotMove()
    chess.reset()
    historyController.clear()
    playerColorRef.current = color
    setPlayerColor(color)
    setOrientation(color)
    persistSettings({ playerColor: color })
    clearPresentationState()
    resetClock()
    updateScreen()

    if (isBotTurn(modeRef.current, color, chess.turn())) scheduleBotMove()
  }

  const prepareHistoryChange = () => {
    invalidateBotMove()
    clearPresentationState()
    clearMatchResult()
  }

  const undoMove = () => {
    if (!historyController.canUndo(mode, playerColor)) return

    prepareHistoryChange()
    const undoneMoves = historyController.undo(mode, playerColor)
    setClockState(clockController.undo(undoneMoves))
    updateScreen()
  }

  const redoMove = () => {
    if (!historyController.canRedo()) return

    prepareHistoryChange()
    const redoneMoves = historyController.redo()
    setClockState(clockController.redo())
    updateScreen()

    if (
      redoneMoves.length === 1 &&
      isBotTurn(mode, playerColor, chess.turn()) &&
      !chess.isGameOver()
    ) {
      scheduleBotMove()
    }
  }

  const fen = chess.fen()
  const gameOver = chess.isGameOver() || Boolean(matchResult)
  const animating = Boolean(activeCapture || activeMove)
  const canHint =
    mode !== 'watch' &&
    !isBotTurn(mode, playerColor, chess.turn()) &&
    !gameOver &&
    !animating &&
    !pendingPromotion

  const showHint = async () => {
    if (!canHint) return
    setMenuOpen(false)
    setHintFailed(false)
    const requestVersion = botRequestGuard.capture()
    const stillAsked = () => botRequestGuard.isCurrent(requestVersion) && chess.fen() === fen
    try {
      const bestMove = await getStockfishMove(fen, HINT_DEPTH)
      if (stillAsked()) setHint(createHint(chess, bestMove))
    } catch (error) {
      // Asking twice cancels the first request; only a broken engine is worth a message.
      if (error.name === 'AbortError' || !stillAsked()) return
      console.error('Stockfish error:', error)
      setHintFailed(true)
    }
  }
  const shownHint = hint?.fen === fen ? hint : null

  shortcutHandlersRef.current = {
    undo: undoMove,
    redo: redoMove,
    hint: showHint,
    flip: () => setOrientation((current) => (current === 'w' ? 'b' : 'w')),
    clearSelection,
    hasSelection: Boolean(selected),
    modalOpen: Boolean(pendingPromotion) || menuOpen || botFailed || hintFailed,
  }

  const pgnExportMeta = () => ({
    mode,
    playerColor,
    difficulty,
    matchResult,
  })

  const copyGamePgn = async () => {
    try {
      await copyPgn(getGamePgn(chess, pgnExportMeta()), navigator.clipboard)
      setCopyStatus('PGN copied')
    } catch {
      setCopyStatus('Unable to copy PGN')
    }
  }

  const downloadGamePgn = () => {
    const pgn = getGamePgn(chess, pgnExportMeta())
    if (!pgn) return

    const url = URL.createObjectURL(
      new Blob([pgn], { type: 'application/x-chess-pgn' }),
    )
    const link = document.createElement('a')
    link.href = url
    link.download = createPgnFilename()
    link.click()
    URL.revokeObjectURL(url)
  }

  const finishPresentation = useCallback((eventId) => {
    if (presentationGate.finish(eventId)) {
      setClockState(clockController.resume())
    }
  }, [clockController, presentationGate, setClockState])

  const completeCapture = useCallback((eventId) => {
    finishPresentation(eventId)
    // A mating capture is followed by the fight with the king; its cue waits for that.
    if (!chess.isCheckmate()) playLaterCue()
    setActiveCapture((current) =>
      current?.id === eventId ? null : current,
    )
  }, [chess, finishPresentation, playLaterCue])

  const completeMove = useCallback((eventId) => {
    finishPresentation(eventId)
    if (!chess.isCheckmate()) playLaterCue()
    setActiveMove((current) =>
      current?.id === eventId ? null : current,
    )
  }, [chess, finishPresentation, playLaterCue])

  const matchAlert = getMatchAlert({
    feedback,
    matchResult,
    turn: chess.turn(),
    isDraw: chess.isDraw(),
  })

  const status = () =>
    formatMatchStatus({
      feedback,
      matchResult,
      turn: chess.turn(),
      isDraw: chess.isDraw(),
    })

  const reducedMotion =
    globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
  const fightsOn = battleMode !== 'off' && !reducedMotion
  // eslint-disable-next-line react-hooks/exhaustive-deps -- one event per position
  const mate = useMemo(() => getMateEvent(chess, lastMove), [chess, fen])
  const mateFight =
    fightsOn && foughtFen !== fen ? mate : null
  const completeMateFight = useCallback(() => {
    setFoughtFen(fen)
    playLaterCue()
  }, [fen, playLaterCue])

  const [musicOn, setMusicOn] = useMusic(
    musicScene({
      menuOpen,
      gameOver,
      fighting: animating || Boolean(mateFight),
      winner: getWinner({ feedback, matchResult, turn: chess.turn() }),
      mode,
      playerColor,
    }),
    Boolean(activeCapture || mateFight),
  )

  const startNewGame = () => {
    setMenuOpen(false)
    resetGame()
  }

  return (
    <main className="play-screen">
      <h1 className="visually-hidden">Battle Chess</h1>
      <p className="visually-hidden">
        Keyboard shortcuts: {shortcutHintLabel(SHORTCUT_ACTIONS.undo)} undo,{' '}
        {shortcutHintLabel(SHORTCUT_ACTIONS.redo)} redo,{' '}
        {shortcutHintLabel(SHORTCUT_ACTIONS.flip)} flip board,{' '}
        {shortcutHintLabel(SHORTCUT_ACTIONS.hint)} hint,{' '}
        {shortcutHintLabel(SHORTCUT_ACTIONS.clearSelection)} clear selection.
      </p>
      <p aria-atomic="true" aria-live="polite" className="visually-hidden">
        {describePosition({ lastMove: verboseHistory.at(-1), status: status() })}
      </p>
      <p aria-live="polite" className="visually-hidden">{shownHint?.text}</p>

      <ChessBoard3D
        board={mate && foughtFen === fen ? boardAfterMate(board, mate) : board}
        orientation={orientation}
        selected={selected}
        legalMoves={legalMoves}
        lastMove={lastMove}
        activeCapture={activeCapture}
        activeMove={activeMove}
        disabled={thinking || mode === 'watch' || gameOver || Boolean(pendingPromotion)}
        feedback={matchFeedback}
        onSquareClick={handleClick}
        onBlow={playBlow}
        onCaptureComplete={completeCapture}
        onMoveComplete={completeMove}
        battleMode={battleMode}
        checkedSquare={foughtFen === fen ? null : getCheckedKingSquare(chess)}
        turnGlow={getTurnGlow({ mode, turn: chess.turn(), gameOver })}
        hint={shownHint}
        mateFight={mateFight}
        onMateFightComplete={completeMateFight}
      />

      <MenuButton onClick={() => setMenuOpen(true)} />

      {pendingPromotion ? (
        <PromotionPicker
          color={pendingPromotion.color}
          onCancel={cancelPromotion}
          onChoose={choosePromotion}
          options={pendingPromotion.options}
        />
      ) : null}

      {gameOver && matchAlert && !animating && !mateFight && !menuOpen ? (
        <EndCard
          alert={matchAlert}
          onMenu={() => setMenuOpen(true)}
          onRematch={startNewGame}
        />
      ) : null}

      {botFailed && !gameOver && !animating && !menuOpen ? (
        <BotFailedCard onMenu={() => setMenuOpen(true)} onRetry={retryBotMove} />
      ) : null}

      {hintFailed && !botFailed && !menuOpen ? (
        <BotFailedCard
          forHint
          onMenu={() => {
            setHintFailed(false)
            setMenuOpen(true)
          }}
          onRetry={showHint}
        />
      ) : null}

      {menuOpen ? (
        <GameMenu
          actions={{
            newGame: startNewGame,
            undo: undoMove,
            redo: redoMove,
            canUndo: historyController.canUndo(mode, playerColor),
            canRedo: historyController.canRedo(),
            hint: showHint,
            canHint,
            flip: () => setOrientation(orientation === 'w' ? 'b' : 'w'),
            setMode: changeMode,
            setPlayerColor: changePlayerColor,
            setDifficulty: (level) => {
              setDifficulty(level)
              persistSettings({ difficulty: level })
            },
            setBattles: (value) => {
              setBattleMode(value)
              persistSettings({ battles: value })
            },
            setMusic: setMusicOn,
            setSound: (on) => setSoundMuted(soundController.setMuted(!on)),
            copyPgn: copyGamePgn,
            downloadPgn: downloadGamePgn,
          }}
          copyStatus={copyStatus}
          history={history}
          onClose={() => setMenuOpen(false)}
          settings={{
            mode,
            playerColor,
            difficulty,
            battles: battleMode,
            sound: !soundMuted,
            music: musicOn,
            reducedMotion,
          }}
        />
      ) : null}
    </main>
  )
}
