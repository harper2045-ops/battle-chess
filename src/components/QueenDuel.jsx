import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { Vector3 } from 'three'
import { hexPose, planHex } from '../battle/signatures.js'
import { useCues } from '../battle/useCues.js'
import { MAX_DELTA, useFightPlayback } from '../battle/useFightPlayback.js'
import { clipOf, useFighter } from '../battle/useFighter.js'
import { Fighter } from './Fighter.jsx'
import { palm } from './bodyParts.js'
import { buildDuelLight } from './duelLight.js'
import { buildFrog } from './frog.js'
import { buildSpell, measureStaff } from './spell.js'
import { buildDust } from './stone.js'
import { BOARD_SURFACE_Y, WALK_RATE } from './fightStage.js'

const CHEST = 0.6
/** Top of the frog's leap, in squares. */
const LEAP = 0.5
const PUFF_SECONDS = 1.6

function findCrystal(queen) {
  const [staff] = queen.held
  if (!staff) throw new Error('This queen has no staff')
  queen.actor.updateMatrixWorld(true)
  return { staff, crystal: measureStaff(staff, staff.worldToLocal(palm(staff.parent, new Vector3()))).crystal }
}

/** Two queens duel with magic; the loser becomes a frog. */
export function QueenDuel({ event, mode, onBlow, onComplete }) {
  const winner = useFighter(event.attacker)
  const loser = useFighter(event.defender)
  const plan = useMemo(() => {
    if (!clipOf(winner, 'hex') || !clipOf(loser, 'hexed')) throw new Error('These queens have no duel clips')
    return planHex(event, { mode })
  }, [event, mode, winner, loser])
  const staffs = useMemo(() => [findCrystal(winner), findCrystal(loser)], [winner, loser])
  const controller = useFightPlayback(plan, event.id, onComplete)
  const playCues = useCues(plan.cues, onBlow)
  const effects = useMemo(() => ({
    light: buildDuelLight(event.attacker.color, event.defender.color),
    burst: buildSpell(event.attacker.color),
    frog: buildFrog(),
    puff: buildDust([0, 0, 0], 0, '#d9ead0'),
  }), [event])
  useEffect(() => () => Object.values(effects).forEach((effect) => effect.dispose()), [effects])

  const winnerGroup = useRef()
  const loserGroup = useRef()
  const [actions, setActions] = useState(() => {
    const pose = hexPose(plan, 0)
    return { attacker: pose.attacker.action, defender: pose.defender.action }
  })

  const place = (elapsed) => {
    const { attacker, defender, magic, frog } = hexPose(plan, elapsed)
    const seconds = elapsed * plan.speed
    winnerGroup.current.position.set(attacker.position[0], BOARD_SURFACE_Y, attacker.position[2])
    winnerGroup.current.rotation.y = attacker.yaw
    loserGroup.current.position.set(plan.target[0], BOARD_SURFACE_Y, plan.target[2])
    loserGroup.current.rotation.y = defender.yaw
    loserGroup.current.visible = defender.visible
    winnerGroup.current.updateMatrixWorld(true)
    loserGroup.current.updateMatrixWorld(true)

    const crystals = staffs.map(({ staff, crystal }) => staff.localToWorld(crystal.clone()))
    effects.light.place(magic, crystals, seconds)
    const chest = new Vector3(plan.target[0], BOARD_SURFACE_Y + CHEST, plan.target[2])
    effects.burst.place({ charge: 0, flight: 1, burst: magic.burst }, crystals[0], chest)

    const { group } = effects.frog
    group.visible = frog.visible
    group.position.set(plan.target[0], BOARD_SURFACE_Y + LEAP * Math.sin((Math.PI / 2) * frog.leap), plan.target[2])
    group.rotation.y = defender.yaw
    // Stretches as it jumps.
    const stretch = 1 + 0.25 * Math.sin(Math.PI * frog.leap)
    group.scale.set(1 / Math.sqrt(stretch), stretch, 1 / Math.sqrt(stretch))
    effects.frog.place(frog.croak, seconds)
    effects.puff.group.position.set(plan.target[0], BOARD_SURFACE_Y + LEAP - 0.1, plan.target[2])
    effects.puff.place(frog.puff * PUFF_SECONDS)
    return { attacker, defender }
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
        pinned
        rate={actions.attacker === 'walk' ? WALK_RATE * plan.walkSpeed : plan.speed}
      />
      <Fighter action={actions.defender} fighter={loser} groupRef={loserGroup} pinned rate={plan.speed} />
      {Object.entries(effects).map(([name, effect]) => <primitive key={name} object={effect.group} />)}
    </>
  )
}
