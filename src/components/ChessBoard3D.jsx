import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import {
  captureDuration,
  getCaptureActions,
  getCaptureAttackerPiece,
  getCapturePose,
  squareToWorld,
} from '../battle/captureAnimation.js'
import {
  getQuietMoveAction,
  getQuietMovePose,
  getQuietMoveYaw,
  quietMoveDuration,
  stepAside,
} from '../battle/moveAnimation.js'
import { isCrowning } from '../battle/crowning.js'
import { unitKey } from '../battle/units.js'
import { FantasyPiece } from './FantasyPiece.jsx'
import { BoardStage } from './BoardStage.jsx'
import { useBoardWood } from './useBoardWood.js'
import { BoardFight } from './BoardFight.jsx'
import { Crowning } from './Crowning.jsx'
import { FightGuard } from './FightGuard.jsx'
import { CheckGlow, HintGlow, TurnGlow } from './BoardGlows.jsx'
import {
  isLastMoveSquare,
  squareHighlightColor,
} from '../game/lastMove.js'
import { getBoardCamera } from '../game/boardCamera.js'
import { detectCoarsePointer, getSquareHitHeight } from '../game/boardInput.js'

/** Shared, so an unmoved piece keeps the same props. */
const NO_OFFSET = [0, 0]

const pieceNames = {
  p: 'Pawn',
  n: 'Knight',
  b: 'Bishop',
  r: 'Rook',
  q: 'Queen',
  k: 'King',
}

function useReducedMotion() {
  const [reduced, setReduced] = useState(false)

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => setReduced(media.matches)
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])

  return reduced
}

function useCoarsePointer() {
  const [coarse, setCoarse] = useState(() => detectCoarsePointer())

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined
    const media = window.matchMedia('(pointer: coarse)')
    const update = () => setCoarse(media.matches)
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])

  return coarse
}

function Material({ color, selected = false }) {
  return (
    <meshStandardMaterial
      color={color === 'w' ? '#eadfca' : '#303846'}
      emissive={selected ? '#d39a31' : '#000000'}
      emissiveIntensity={selected ? 0.55 : 0}
      metalness={0.25}
      roughness={0.5}
    />
  )
}

function ProceduralPiece({ piece, selected = false }) {
  const material = { color: piece.color, selected }

  return (
    <group scale={0.78} rotation-y={piece.color === 'b' ? Math.PI : 0}>
      <mesh position-y={0.1} castShadow>
        <cylinderGeometry args={[0.38, 0.43, 0.2, 20]} />
        <Material {...material} />
      </mesh>
      <mesh position-y={0.27} castShadow>
        <cylinderGeometry args={[0.29, 0.35, 0.14, 20]} />
        <Material {...material} />
      </mesh>

      {piece.type === 'p' && (
        <>
          <mesh position-y={0.57} castShadow>
            <coneGeometry args={[0.22, 0.55, 20]} />
            <Material {...material} />
          </mesh>
          <mesh position-y={0.9} castShadow>
            <sphereGeometry args={[0.19, 20, 14]} />
            <Material {...material} />
          </mesh>
        </>
      )}

      {piece.type === 'r' && (
        <>
          <mesh position-y={0.62} castShadow>
            <cylinderGeometry args={[0.26, 0.31, 0.72, 12]} />
            <Material {...material} />
          </mesh>
          <mesh position-y={1.02} castShadow>
            <boxGeometry args={[0.62, 0.22, 0.62]} />
            <Material {...material} />
          </mesh>
        </>
      )}

      {piece.type === 'n' && (
        <>
          <mesh position={[0, 0.62, 0.02]} rotation-x={-0.18} castShadow>
            <coneGeometry args={[0.32, 0.74, 8]} />
            <Material {...material} />
          </mesh>
          <mesh position={[0, 0.95, -0.14]} rotation-x={0.32} castShadow>
            <boxGeometry args={[0.38, 0.5, 0.3]} />
            <Material {...material} />
          </mesh>
          <mesh position={[0, 1.08, -0.31]} rotation-x={Math.PI / 2} castShadow>
            <coneGeometry args={[0.2, 0.36, 8]} />
            <Material {...material} />
          </mesh>
        </>
      )}

      {piece.type === 'b' && (
        <>
          <mesh position-y={0.66} castShadow>
            <coneGeometry args={[0.33, 0.82, 20]} />
            <Material {...material} />
          </mesh>
          <mesh position-y={1.13} castShadow>
            <sphereGeometry args={[0.2, 20, 14]} />
            <Material {...material} />
          </mesh>
        </>
      )}

      {(piece.type === 'q' || piece.type === 'k') && (
        <>
          <mesh position-y={0.7} castShadow>
            <coneGeometry args={[0.36, 0.9, 24]} />
            <Material {...material} />
          </mesh>
          <mesh position-y={1.14} castShadow>
            <cylinderGeometry args={[0.26, 0.2, 0.2, 12]} />
            <Material {...material} />
          </mesh>
          {piece.type === 'q' ? (
            <mesh position-y={1.36} castShadow>
              <sphereGeometry args={[0.15, 16, 12]} />
              <Material {...material} />
            </mesh>
          ) : (
            <group position-y={1.38}>
              <mesh castShadow>
                <boxGeometry args={[0.12, 0.42, 0.12]} />
                <Material {...material} />
              </mesh>
              <mesh position-y={0.06} castShadow>
                <boxGeometry args={[0.36, 0.11, 0.12]} />
                <Material {...material} />
              </mesh>
            </group>
          )}
        </>
      )}
    </group>
  )
}

/** A unit of the army, or a plain chess piece while its model loads or if it can't. */
function Piece({ piece, selected = false, action = 'idle', yaw }) {
  const plain = <ProceduralPiece piece={piece} selected={selected} />
  // Keyed by unit, so a plain stand-in never sticks to a square another piece moves onto.
  return (
    <FightGuard key={unitKey(piece)} fallback={plain}>
      <Suspense fallback={plain}>
        <FantasyPiece piece={piece} selected={selected} action={action} yaw={yaw} />
      </Suspense>
    </FightGuard>
  )
}

/** The single fixed view, refitted whenever the window changes shape. */
function Camera({ orientation }) {
  const { camera, invalidate, size } = useThree()

  useLayoutEffect(() => {
    const view = getBoardCamera({ aspect: size.width / size.height, orientation })
    camera.fov = view.fov
    camera.position.set(...view.position)
    camera.lookAt(...view.target)
    camera.updateProjectionMatrix()
    invalidate()
  }, [camera, invalidate, orientation, size.width, size.height])

  return null
}

function CaptureActors({ event, onComplete, reducedMotion }) {
  const attacker = useRef()
  const defender = useRef()
  const elapsed = useRef(0)
  const done = useRef(false)
  const [actions, setActions] = useState(() =>
    getCaptureActions(0, reducedMotion),
  )
  const [attackerPiece, setAttackerPiece] = useState(() =>
    getCaptureAttackerPiece(event, 0),
  )

  useFrame((_, delta) => {
    if (done.current) return

    elapsed.current += delta * 1000
    const duration = reducedMotion ? 80 : captureDuration
    const progress = Math.min(1, elapsed.current / duration)
    const pose = getCapturePose(event, progress)
    const nextActions = getCaptureActions(progress, reducedMotion)
    const nextAttacker = getCaptureAttackerPiece(event, progress)

    setActions((current) =>
      current.attacker === nextActions.attacker &&
      current.defender === nextActions.defender
        ? current
        : nextActions,
    )
    setAttackerPiece((current) =>
      current.type === nextAttacker.type && current.color === nextAttacker.color
        ? current
        : nextAttacker,
    )

    attacker.current.position.set(...pose.attacker)
    defender.current.position.set(...pose.defender)
    defender.current.rotation.z = pose.defenderRotation
    defender.current.scale.setScalar(pose.defenderScale)

    if (progress === 1) {
      done.current = true
      onComplete(event.id)
    }
  })

  return (
    <>
      <group ref={attacker} position={squareToWorld(event.from)}>
        <Piece piece={attackerPiece} action={actions.attacker} />
      </group>
      <group ref={defender} position={squareToWorld(event.defenderSquare)}>
        <Piece piece={event.defender} action={actions.defender} />
      </group>
    </>
  )
}


function MoveActor({ move, onFinished, reducedMotion }) {
  const actor = useRef()
  const elapsed = useRef(0)
  const done = useRef(false)
  const [action, setAction] = useState(() =>
    getQuietMoveAction(0, reducedMotion),
  )
  const [yaw, setYaw] = useState(() =>
    getQuietMoveYaw(move, 0, move.piece.color),
  )

  useFrame((_, delta) => {
    if (done.current) return

    elapsed.current += delta * 1000
    const duration = quietMoveDuration(move.from, move.to, reducedMotion)
    const progress = Math.min(1, elapsed.current / duration)
    const pose = getQuietMovePose(move, progress)
    const nextAction = getQuietMoveAction(progress, reducedMotion)
    const nextYaw = getQuietMoveYaw(move, progress, move.piece.color)

    setAction((current) => (current === nextAction ? current : nextAction))
    setYaw((current) =>
      Math.abs(current - nextYaw) < 1e-4 ? current : nextYaw,
    )

    actor.current.position.set(...pose)

    if (progress === 1) {
      done.current = true
      onFinished()
    }
  })

  return (
    <group ref={actor} position={squareToWorld(move.from)}>
      <Piece piece={move.piece} action={action} yaw={yaw} />
    </group>
  )
}

/** Primary mover plus castling rook companion; completes when all finish. */
function QuietMoveActors({ event, onComplete, reducedMotion }) {
  const pending = useRef(1 + (event.companions?.length ?? 0))
  const finished = useRef(false)

  const onFinished = () => {
    pending.current -= 1
    if (pending.current <= 0 && !finished.current) {
      finished.current = true
      onComplete(event.id)
    }
  }

  const movers = [
    { piece: event.piece, from: event.from, to: event.to },
    ...(event.companions ?? []),
  ]

  return (
    <>
      {movers.map((move) => (
        <MoveActor
          key={`${move.from}-${move.to}`}
          move={move}
          onFinished={onFinished}
          reducedMotion={reducedMotion}
        />
      ))}
    </>
  )
}

/** Shuffles a standing piece out of a walker's way, and back once it has passed. */
function StepAside({ offset, children }) {
  const group = useRef()
  useFrame((_, delta) => {
    const ease = 1 - Math.exp(-Math.min(delta, 0.1) * 6)
    const { position } = group.current
    position.x += (offset[0] - position.x) * ease
    position.z += (offset[1] - position.z) * ease
  })
  return <group ref={group}>{children}</group>
}

function Scene({
  board,
  orientation,
  selected,
  legalMoves,
  lastMove,
  activeCapture,
  activeMove,
  disabled,
  onSquareClick,
  onBlow,
  onCaptureComplete,
  onMoveComplete,
  reducedMotion,
  coarsePointer,
  battleMode,
  checkedSquare,
  turnGlow,
  hint,
  mateFight,
  onMateFightComplete,
}) {
  const legal = useMemo(() => new Set(legalMoves), [legalMoves])
  const hitHeight = getSquareHitHeight(coarsePointer)
  const textures = useBoardWood()

  const animating = Boolean(activeCapture || activeMove)
  const fightsOn = battleMode !== 'off' && !reducedMotion
  const mate = mateFight && !animating ? mateFight : null
  const fight = fightsOn ? activeCapture ?? mate : null
  const walker = activeMove ?? fight

  // A promoting pawn walks or fights first; once he has arrived he is crowned.
  const crowning = [activeCapture, activeMove].find((event) => isCrowning(event, fightsOn)) ?? null
  const [arrived, setArrived] = useState(null)
  const crowned = crowning && arrived === crowning.id ? crowning : null
  const finish = crowning ? setArrived : null

  return (
    <>
      <Camera orientation={orientation} />
      <BoardStage textures={textures} orientation={orientation} />

      {board.flat().map(({ piece, square }) => {
        const [x, , z] = squareToWorld(square)
        const file = square.charCodeAt(0) - 97
        const rank = Number(square[1]) - 1
        const isSelected = square === selected
        const isLegal = legal.has(square)
        const isLastMove = isLastMoveSquare(lastMove, square)
        const isDark = (file + rank) % 2 === 0
        const hideCommittedAttacker =
          (activeCapture &&
            square === activeCapture.to &&
            piece?.color === activeCapture.attacker.color) ||
          (mate && (square === mate.from || square === mate.to))
        const hideQuietMover =
          activeMove &&
          piece?.color === activeMove.piece.color &&
          (square === activeMove.to ||
            (activeMove.companions ?? []).some(
              (companion) => square === companion.to,
            ))

        return (
          <group
            key={square}
            position={[x, 0, z]}
            onClick={(event) => {
              event.stopPropagation()
              if (!disabled) onSquareClick(square)
            }}
          >
            <mesh position-y={-0.02}>
              <boxGeometry args={[1, 0.12, 1]} />
              <meshStandardMaterial
                map={isDark ? textures.walnut : textures.maple}
                roughness={0.36}
                metalness={0.02}
              />
            </mesh>
            {(isSelected || isLegal || isLastMove) && (
              <mesh position-y={0.043} rotation-x={-Math.PI / 2}>
                <planeGeometry args={[0.985, 0.985]} />
                <meshBasicMaterial
                  color={squareHighlightColor({ isSelected, isLegal, isLastMove, isDark })}
                  transparent
                  opacity={isSelected ? 0.58 : isLegal ? 0.32 : 0.26}
                  depthWrite={false}
                />
              </mesh>
            )}
            {coarsePointer ? (
              <mesh position-y={hitHeight / 2} visible={false}>
                <boxGeometry args={[0.99, hitHeight, 0.99]} />
              </mesh>
            ) : null}
            {isLegal && !piece && (
              <mesh position-y={0.06} rotation-x={-Math.PI / 2}>
                <circleGeometry args={[0.14, 20]} />
                <meshBasicMaterial color="#263c25" transparent opacity={0.65} />
              </mesh>
            )}
            {piece && !hideCommittedAttacker && !hideQuietMover && (
              <StepAside offset={walker ? stepAside(square, walker.from, walker.to) : NO_OFFSET}>
                <mesh position={[0.04, 0.046, 0.05]} rotation-x={-Math.PI / 2}>
                  <planeGeometry args={[0.9, 0.9]} />
                  <meshBasicMaterial map={textures.shadow} transparent opacity={0.56} depthWrite={false} />
                </mesh>
                <Piece piece={piece} selected={isSelected} />
              </StepAside>
            )}
          </group>
        )
      })}

      {fight && !crowned && (
        <Suspense fallback={null}>
          <BoardFight
            key={fight.id}
            event={fight}
            mode={battleMode}
            onBlow={onBlow}
            onComplete={fight === mate ? onMateFightComplete : finish ?? onCaptureComplete}
          />
        </Suspense>
      )}

      {activeCapture && !fightsOn && (
        <CaptureActors
          key={activeCapture.id}
          event={activeCapture}
          onComplete={onCaptureComplete}
          reducedMotion={reducedMotion}
        />
      )}

      {crowned && (
        <FightGuard key={crowned.id} onFail={() => (crowned === activeCapture ? onCaptureComplete : onMoveComplete)(crowned.id)}>
          <Suspense fallback={null}>
            <Crowning
              event={crowned}
              mode={battleMode}
              onBlow={onBlow}
              onComplete={crowned === activeCapture ? onCaptureComplete : onMoveComplete}
            />
          </Suspense>
        </FightGuard>
      )}

      {activeMove && !activeCapture && !crowned && (
        <QuietMoveActors
          key={activeMove.id}
          event={activeMove}
          onComplete={finish ?? onMoveComplete}
          reducedMotion={reducedMotion}
        />
      )}

      {checkedSquare && !animating && !mate && (
        <CheckGlow square={checkedSquare} reducedMotion={reducedMotion} />
      )}
      {turnGlow && !animating && <TurnGlow color={turnGlow} />}
      {hint && !animating && <HintGlow hint={hint} />}
    </>
  )
}

export function ChessBoard3D({
  board,
  orientation,
  selected,
  legalMoves,
  lastMove,
  activeCapture,
  activeMove,
  disabled,
  feedback,
  onSquareClick,
  onBlow,
  onCaptureComplete,
  onMoveComplete,
  battleMode = 'full',
  checkedSquare = null,
  turnGlow = null,
  hint = null,
  mateFight = null,
  onMateFightComplete,
}) {
  const reducedMotion = useReducedMotion()
  const coarsePointer = useCoarsePointer()
  const animating = Boolean(activeCapture || activeMove)

  return (
    <div
      className={`chess-board-3d chess-board-3d--${feedback}${coarsePointer ? ' chess-board-3d--coarse' : ''}`}
    >
      <Canvas
        aria-label="Interactive 3D chess board"
        camera={{ fov: 42, near: 0.1, far: 100 }}
        dpr={[1, 1.5]}
        frameloop={animating || !reducedMotion ? 'always' : 'demand'}
      >
        <Scene
          board={board}
          orientation={orientation}
          selected={selected}
          legalMoves={legalMoves}
          lastMove={lastMove}
          activeCapture={activeCapture}
          activeMove={activeMove}
          disabled={disabled}
          onSquareClick={onSquareClick}
          onBlow={onBlow}
          onCaptureComplete={onCaptureComplete}
          onMoveComplete={onMoveComplete}
          reducedMotion={reducedMotion}
          coarsePointer={coarsePointer}
          battleMode={battleMode}
          checkedSquare={checkedSquare}
          turnGlow={turnGlow}
          hint={hint}
          mateFight={mateFight}
          onMateFightComplete={onMateFightComplete}
        />
      </Canvas>

      <div className="board-accessible-controls" role="grid" aria-label="Chess board controls">
        {board.flat().map(({ piece, square }) => (
          <button
            key={square}
            type="button"
            disabled={disabled || Boolean(activeCapture || activeMove)}
            onClick={() => onSquareClick(square)}
            aria-label={`${square.toUpperCase()}${piece ? ` ${piece.color === 'w' ? 'White' : 'Black'} ${pieceNames[piece.type]}` : ' empty'}${isLastMoveSquare(lastMove, square) ? (square === lastMove.from ? ', last move from' : ', last move to') : ''}`}
          />
        ))}
      </div>
    </div>
  )
}
