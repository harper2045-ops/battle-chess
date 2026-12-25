import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { crowningPose, planCrowning } from '../battle/crowning.js'
import { useCues } from '../battle/useCues.js'
import { MAX_DELTA, useFightPlayback } from '../battle/useFightPlayback.js'
import { useFighter } from '../battle/useFighter.js'
import { Fighter } from './Fighter.jsx'
import { buildCrownLight, gild } from './crownLight.js'
import { BOARD_SURFACE_Y } from './fightStage.js'

/** A pawn on the last row kneels, and rises as the piece he becomes. Skipped like a fight. */
export function Crowning({ event, mode, onBlow, onComplete }) {
  const plan = useMemo(() => planCrowning(event, { mode }), [event, mode])
  const pawn = useFighter(plan.pawn)
  const piece = useFighter(plan.piece)
  const controller = useFightPlayback(plan, event.id, onComplete)
  const playCues = useCues(plan.cues, onBlow)
  const gilt = useMemo(() => ({ pawn: gild(pawn.actor), piece: gild(piece.actor) }), [pawn, piece])
  const light = useMemo(() => buildCrownLight(), [])
  useEffect(() => () => { gilt.pawn.dispose(); gilt.piece.dispose() }, [gilt])
  useEffect(() => () => light.dispose(), [light])

  const pawnGroup = useRef()
  const pieceGroup = useRef()

  const place = (elapsed) => {
    const pose = crowningPose(plan, elapsed)
    for (const [group, at, skin] of [[pawnGroup, pose.pawn, gilt.pawn], [pieceGroup, pose.piece, gilt.piece]]) {
      group.current.position.set(plan.square[0], BOARD_SURFACE_Y, plan.square[2])
      group.current.rotation.y = at.yaw
      group.current.scale.setScalar(at.scale ?? 1)
      group.current.visible = at.visible
      skin.shine(at.gilt)
    }
    light.place(pose.light, elapsed * plan.speed)
  }

  // Stand him on his square before the first frame is drawn.
  useLayoutEffect(() => {
    place(controller.getState().elapsed)
  })

  useFrame((_, delta) => {
    if (controller.getState().completed) return
    controller.tick(Math.min(delta, MAX_DELTA))
    const { elapsed, completed } = controller.getState()
    place(elapsed)
    if (!completed) playCues(elapsed)
  })

  return (
    <>
      <Fighter action="oath" fighter={pawn} groupRef={pawnGroup} pinned rate={plan.speed} />
      <Fighter action="idle" fighter={piece} groupRef={pieceGroup} />
      <primitive object={light.group} position={[plan.square[0], BOARD_SURFACE_Y, plan.square[2]]} />
    </>
  )
}
