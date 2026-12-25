import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { knightingPose, planKnighting } from '../battle/signatures.js'
import { useCues } from '../battle/useCues.js'
import { MAX_DELTA, useFightPlayback } from '../battle/useFightPlayback.js'
import { clipOf, useFighter } from '../battle/useFighter.js'
import { Fighter } from './Fighter.jsx'
import { throwWeapons } from './flyingLimb.js'
import { BOARD_SURFACE_Y, WALK_RATE } from './fightStage.js'

/** Where sword and shield land: squares to his left and ahead of the square's middle. */
const LANDING = {
  shield: { at: [0.4, -0.16], heading: [0.6, -1] },
  sword: { at: [-0.4, -0.12], heading: [-0.3, -1] },
}

/** The bishop knights a knight, then hammers him into the board like a tent peg. */
export function Knighting({ event, mode, onBlow, onComplete }) {
  const bishop = useFighter(event.attacker)
  const knight = useFighter(event.defender)
  const plan = useMemo(() => {
    if (!clipOf(bishop, 'dub')) throw new Error('This bishop has no dub clip')
    if (!clipOf(knight, 'kneel')) throw new Error('This knight has no kneel clip')
    return planKnighting(event, { mode })
  }, [event, mode, bishop, knight])
  const controller = useFightPlayback(plan, event.id, onComplete)
  const playCues = useCues(plan.cues, onBlow)

  const stage = useRef()
  const bishopGroup = useRef()
  const knightGroup = useRef()
  const thrown = useRef(null)
  const [actions, setActions] = useState(() => {
    const pose = knightingPose(plan, 0)
    return { attacker: pose.attacker.action, defender: pose.defender.action }
  })

  const place = (elapsed) => {
    const pose = knightingPose(plan, elapsed)
    const { attacker, defender } = pose
    bishopGroup.current.position.set(attacker.position[0], BOARD_SURFACE_Y, attacker.position[2])
    bishopGroup.current.rotation.y = attacker.yaw
    if (elapsed >= plan.blowsAt[0] && !thrown.current) {
      knightGroup.current.updateMatrixWorld(true)
      thrown.current = throwWeapons({
        held: knight.held,
        landing: knight.held.map((prop) => (/shield/.test(prop.name) ? LANDING.shield : LANDING.sword)),
        yaw: defender.yaw,
        target: plan.target,
        floor: BOARD_SURFACE_Y,
        stage: stage.current,
      })
    }
    knightGroup.current.position.set(plan.target[0], BOARD_SURFACE_Y - defender.driven, plan.target[2])
    knightGroup.current.rotation.y = defender.yaw
    knightGroup.current.visible = defender.visible
    thrown.current?.forEach((flight) => flight.place((elapsed - plan.blowsAt[0]) * plan.speed, defender.gone))
    return pose
  }

  // Stand both on their squares before the first frame is drawn.
  useLayoutEffect(() => {
    place(controller.getState().elapsed)
  })

  useFrame((_, delta) => {
    if (controller.getState().completed) return
    controller.tick(Math.min(delta, MAX_DELTA))
    const { elapsed, completed } = controller.getState()
    const pose = place(elapsed)
    if (!completed) playCues(elapsed)
    setActions((current) =>
      current.attacker === pose.attacker.action && current.defender === pose.defender.action
        ? current
        : { attacker: pose.attacker.action, defender: pose.defender.action })
  })

  return (
    <group ref={stage}>
      <Fighter
        action={actions.attacker}
        fighter={bishop}
        groupRef={bishopGroup}
        pinned
        rate={actions.attacker === 'walk' ? WALK_RATE * plan.walkSpeed : plan.speed}
      />
      <Fighter
        action={actions.defender}
        fighter={knight}
        groupRef={knightGroup}
        rate={plan.speed}
      />
    </group>
  )
}
