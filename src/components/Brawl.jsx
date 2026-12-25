import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { brawlPose, planBrawl } from '../battle/brawls.js'
import { useCues } from '../battle/useCues.js'
import { MAX_DELTA, useFightPlayback } from '../battle/useFightPlayback.js'
import { clipOf, useFighter } from '../battle/useFighter.js'
import { Fighter } from './Fighter.jsx'
import { BOARD_SURFACE_Y, WALK_RATE } from './fightStage.js'

const SINK_DEPTH = 0.7

/** An everyday fight: the attacker's own little story, with the loser playing along. */
export function Brawl({ event, mode, onBlow, onComplete }) {
  const winner = useFighter(event.attacker)
  const loser = useFighter(event.defender)
  const plan = useMemo(() => {
    const planned = planBrawl(event, { mode })
    if (!clipOf(winner, 'brawl') || !clipOf(loser, planned.victimClip)) throw new Error('These units have no brawl clips')
    return planned
  }, [event, mode, winner, loser])
  const controller = useFightPlayback(plan, event.id, onComplete)
  const playCues = useCues(plan.cues, onBlow)
  const winnerGroup = useRef()
  const loserGroup = useRef()
  const [actions, setActions] = useState(() => {
    const pose = brawlPose(plan, 0)
    return { attacker: pose.attacker.action, defender: pose.defender.action }
  })

  const place = (elapsed) => {
    const pose = brawlPose(plan, elapsed)
    const { attacker, defender } = pose
    winnerGroup.current.position.set(attacker.position[0], BOARD_SURFACE_Y, attacker.position[2])
    winnerGroup.current.rotation.y = attacker.yaw
    loserGroup.current.position.set(plan.target[0], BOARD_SURFACE_Y - SINK_DEPTH * defender.sunk, plan.target[2])
    loserGroup.current.rotation.y = defender.yaw
    loserGroup.current.visible = defender.sunk < 1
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
    <>
      <Fighter
        action={actions.attacker}
        fighter={winner}
        groupRef={winnerGroup}
        rate={actions.attacker === 'walk' ? WALK_RATE * plan.walkSpeed : plan.speed}
      />
      <Fighter action={actions.defender} fighter={loser} groupRef={loserGroup} rate={plan.speed} />
    </>
  )
}
