import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { AnimationMixer, Vector3 } from 'three'
import { GOLEM_GROWTH, planSmash, smashPose } from '../battle/signatures.js'
import timing from '../battle/signatureTiming.json'
import { unitKey } from '../battle/units.js'
import { MAX_DELTA, useFightPlayback } from '../battle/useFightPlayback.js'
import { clipOf, findRoot, useFighter } from '../battle/useFighter.js'
import { Fighter } from './Fighter.jsx'
import { highestBone, palm } from './bodyParts.js'
import { throwLimb } from './flyingLimb.js'
import { BOARD_SURFACE_Y, WALK_RATE } from './fightStage.js'

/** From the golem's wrist to the middle of its fist, in squares at full growth. */
const FIST = 0.11
const UP = new Vector3(0, 1, 0)
/** How far the first blow drives his helmet down, in squares. */
const HEAD_DROP = 0.15
/** What the second blow leaves of his height, and how far it spreads him. */
const PANCAKE = 0.09
const SPREAD = 0.45
/** Where spear and shield land: squares to his left and ahead of the square's middle. */
const LANDING = [
  { at: [-0.3, -0.12], heading: [0.25, 1] },
  { at: [0.32, -0.14], heading: [1, 0.2] },
]

/** How far ahead of its hips the golem's fist comes down, in squares at full growth. */
function measureReach({ actor, animations }, key) {
  const mixer = new AnimationMixer(actor)
  mixer.clipAction(clipOf({ animations }, 'smash')).play()
  mixer.setTime(timing.smash.bonk)
  actor.updateMatrixWorld(true)
  const fist = palm(actor.getObjectByName(timing.hands[key].right), new Vector3())
  const hips = findRoot(actor).getWorldPosition(new Vector3())
  mixer.stopAllAction()
  mixer.uncacheRoot(actor)
  // Before MODEL_TURN the model's front is +Z.
  return (fist.z - hips.z) * GOLEM_GROWTH + FIST
}

/** The rook golem hammers a pawn's head in, then flattens the rest of him. */
export function PawnSmash({ event, mode, onBlow, onComplete }) {
  const golem = useFighter(event.attacker)
  const pawn = useFighter(event.defender)
  const plan = useMemo(() => {
    if (!clipOf(pawn, 'poke')) throw new Error('This pawn has no poke clip')
    return planSmash(event, { mode, reach: measureReach(golem, unitKey(event.attacker)) })
  }, [event, mode, golem, pawn])
  const head = useMemo(() => {
    const bone = highestBone(pawn.actor)
    return { bone, rest: bone.position.clone() }
  }, [pawn])
  const controller = useFightPlayback(plan, event.id, onComplete)

  const stage = useRef()
  const golemGroup = useRef()
  const pawnGroup = useRef()
  const thrown = useRef(null)
  const blows = useRef(0)
  const [actions, setActions] = useState(() => {
    const pose = smashPose(plan, 0)
    return { attacker: pose.attacker.action, defender: pose.defender.action }
  })

  const dropWeapons = (yaw) => {
    pawnGroup.current.updateMatrixWorld(true)
    const turned = ([left, ahead]) => new Vector3(-left, 0, -ahead).applyAxisAngle(UP, yaw)
    thrown.current = pawn.held.map((prop, index) => {
      const { at, heading } = LANDING[index % LANDING.length]
      const flight = throwLimb({
        limb: prop.clone(true),
        world: prop.matrixWorld,
        spot: turned(at).add(new Vector3(plan.target[0], 0, plan.target[2])),
        heading: turned(heading).normalize(),
        floor: BOARD_SURFACE_Y,
      })
      prop.visible = false
      stage.current.add(flight.group)
      return flight
    })
  }

  const place = (elapsed) => {
    const pose = smashPose(plan, elapsed)
    const { attacker, defender } = pose
    golemGroup.current.position.set(attacker.position[0], BOARD_SURFACE_Y, attacker.position[2])
    golemGroup.current.rotation.y = attacker.yaw
    golemGroup.current.scale.setScalar(attacker.scale)

    const group = pawnGroup.current
    const wide = 1 + SPREAD * defender.flat
    group.position.set(plan.target[0], BOARD_SURFACE_Y - 0.1 * defender.gone, plan.target[2])
    group.rotation.y = defender.yaw
    if (elapsed >= plan.slamAt && !thrown.current) dropWeapons(defender.yaw)
    group.scale.set(wide, 1 - (1 - PANCAKE) * defender.flat, wide)
    group.visible = defender.gone < 1
    if (defender.sunken > 0) {
      const { bone, rest } = head
      bone.position.copy(rest)
      bone.parent.updateWorldMatrix(true, false)
      const at = bone.parent.localToWorld(rest.clone())
      at.y -= HEAD_DROP * defender.sunken * (1 - defender.flat)
      bone.position.copy(bone.parent.worldToLocal(at))
    }
    thrown.current?.forEach((flight) => flight.place((elapsed - plan.slamAt) * plan.speed, defender.gone))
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
    if (!completed && elapsed >= plan.blowsAt[blows.current]) {
      blows.current += 1
      onBlow?.()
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
        fighter={golem}
        groupRef={golemGroup}
        pinned
        rate={actions.attacker === 'walk' ? WALK_RATE * plan.walkSpeed : plan.speed}
      />
      <Fighter
        action={actions.defender}
        fighter={pawn}
        groupRef={pawnGroup}
        rate={plan.speed}
      />
    </group>
  )
}
