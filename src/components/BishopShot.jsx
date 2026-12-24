import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { AnimationMixer } from 'three'
import { planShooting, shootingPose } from '../battle/signatures.js'
import timing from '../battle/signatureTiming.json'
import { unitKey } from '../battle/units.js'
import { MAX_DELTA, useFightPlayback } from '../battle/useFightPlayback.js'
import { clipOf, useFighter } from '../battle/useFighter.js'
import { SOUND_KINDS } from '../game/sound.js'
import { Fighter } from './Fighter.jsx'
import { palm } from './bodyParts.js'
import { throwWeapons } from './flyingLimb.js'
import { MUZZLE, buildPistol, buildSmoke } from './pistol.js'
import { BOARD_SURFACE_Y, WALK_RATE } from './fightStage.js'

const SINK_DEPTH = 0.4
/** Where the mace lands: squares to the bishop's left and ahead of his square's middle. */
const LANDING = [{ at: [-0.32, 0.12], heading: [-0.4, 1] }]

/** Puts a pistol in the king's left hand that points straight ahead when he fires. */
function armKing({ actor, animations }, key) {
  const mixer = new AnimationMixer(actor)
  mixer.clipAction(clipOf({ animations }, 'shoot')).play()
  mixer.setTime(timing.shoot.shot)
  actor.updateMatrixWorld(true)
  const hand = actor.getObjectByName(timing.hands[key].left)
  const pistol = buildPistol()
  // Built pointing along +Z, the model's own front before MODEL_TURN.
  palm(hand, pistol.position)
  pistol.updateMatrixWorld(true)
  hand.attach(pistol)
  pistol.visible = false
  mixer.stopAllAction()
  mixer.uncacheRoot(actor)
  return pistol
}

/** The bishop shows off his swordplay; the king sighs and shoots him: the 1988 joke. */
export function BishopShot({ event, mode, onBlow, onComplete }) {
  const king = useFighter(event.attacker)
  const bishop = useFighter(event.defender)
  const plan = useMemo(() => planShooting(event, { mode }), [event, mode])
  const pistol = useMemo(() => {
    if (!clipOf(bishop, 'flourish')) throw new Error('This bishop has no flourish clip')
    return armKing(king, unitKey(event.attacker))
  }, [king, bishop, event])
  const controller = useFightPlayback(plan, event.id, onComplete)

  const stage = useRef()
  const kingGroup = useRef()
  const bishopGroup = useRef()
  const thrown = useRef(null)
  const smoke = useRef([])
  const fired = useRef(false)
  const [actions, setActions] = useState(() => {
    const pose = shootingPose(plan, 0)
    return { attacker: pose.attacker.action, defender: pose.defender.action }
  })

  const puff = (startAt, options) => {
    pistol.updateWorldMatrix(true, false)
    const from = pistol.localToWorld(MUZZLE.clone())
    const direction = from.clone().sub(pistol.localToWorld(MUZZLE.clone().setZ(0))).normalize()
    const cloud = buildSmoke({ from, direction, ...options })
    stage.current.add(cloud.group)
    smoke.current.push({ cloud, startAt })
  }

  const place = (elapsed) => {
    const pose = shootingPose(plan, elapsed)
    const { attacker, defender } = pose
    kingGroup.current.position.set(attacker.position[0], BOARD_SURFACE_Y, attacker.position[2])
    kingGroup.current.rotation.y = attacker.yaw
    pistol.visible = attacker.armed
    bishopGroup.current.position.set(plan.target[0], BOARD_SURFACE_Y - SINK_DEPTH * defender.sunk, plan.target[2])
    bishopGroup.current.rotation.y = defender.yaw
    bishopGroup.current.visible = defender.sunk < 1

    if (elapsed >= plan.shotAt && smoke.current.length === 0) puff(plan.shotAt)
    if (elapsed >= plan.blowAt && smoke.current.length === 1) puff(plan.blowAt, { size: 0.5, flash: false, life: 0.9 })
    smoke.current.forEach(({ cloud, startAt }) => cloud.place((elapsed - startAt) * plan.speed))
    if (elapsed >= plan.shotAt && !thrown.current) {
      bishopGroup.current.updateMatrixWorld(true)
      thrown.current = throwWeapons({
        held: bishop.held, landing: LANDING, yaw: defender.yaw, target: plan.target, floor: BOARD_SURFACE_Y, stage: stage.current,
      })
    }
    thrown.current?.forEach((flight) => flight.place((elapsed - plan.shotAt) * plan.speed, defender.sunk))
    return pose
  }

  // Stand both on their squares before the first frame is drawn.
  useLayoutEffect(() => {
    place(controller.getState().elapsed)
  })

  useEffect(() => {
    const clouds = smoke.current
    return () => clouds.forEach(({ cloud }) => cloud.dispose())
  }, [])

  useFrame((_, delta) => {
    if (controller.getState().completed) return
    controller.tick(Math.min(delta, MAX_DELTA))
    const { elapsed, completed } = controller.getState()
    const pose = place(elapsed)
    if (!completed && !fired.current && elapsed >= plan.shotAt) {
      fired.current = true
      onBlow?.(SOUND_KINDS.shot)
    }
    setActions((current) =>
      current.attacker === pose.attacker.action && current.defender === pose.defender.action
        ? current
        : { attacker: pose.attacker.action, defender: pose.defender.action })
  })

  return (
    <group ref={stage}>
      <Fighter
        action={actions.attacker}
        fighter={king}
        groupRef={kingGroup}
        pinned
        rate={actions.attacker === 'walk' ? WALK_RATE * plan.walkSpeed : plan.speed}
      />
      <Fighter
        action={actions.defender}
        fighter={bishop}
        groupRef={bishopGroup}
        rate={plan.speed}
      />
    </group>
  )
}
