import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { AnimationMixer, Box3, Group, Plane, Quaternion, Vector3 } from 'three'
import { GOLEM_GROWTH, mealPose, planMeal } from '../battle/signatures.js'
import timing from '../battle/signatureTiming.json'
import { unitKey } from '../battle/units.js'
import { MAX_DELTA, useFightPlayback } from '../battle/useFightPlayback.js'
import { clipOf, findRoot, useFighter } from '../battle/useFighter.js'
import { Fighter } from './Fighter.jsx'
import { BOARD_SURFACE_Y, WALK_RATE } from './fightStage.js'

const UP = new Vector3(0, 1, 0)
const RIGHT = new Vector3(1, 0, 0)
/** Where the mouth is on the golem's sculpt: share of its height, and squares forward. */
const MOUTH_HEIGHT = 0.8
const MOUTH_FORWARD = 0.13
/** The queen gets a little smaller on her way down, or her skirts hide the golem. */
const SQUEEZE = 0.25
/** Clipping plane distance that hides nothing. */
const NOWHERE = 1000

function highestBone(actor) {
  let best = null
  let top = -Infinity
  const at = new Vector3()
  actor.traverse((node) => {
    if (!node.isBone) return
    node.getWorldPosition(at)
    if (at.y > top) {
      top = at.y
      best = node
    }
  })
  return best
}

/** Middle of the hand: the wrist and the bones it carries. */
function palm(hand, out) {
  hand.getWorldPosition(out)
  const at = new Vector3()
  let count = 1
  for (const child of hand.children) {
    if (!child.isBone) continue
    out.add(child.getWorldPosition(at))
    count += 1
  }
  return out.divideScalar(count)
}

/** Finds the golem's fists and mouth, and how far ahead the fists close. */
function measureGolem({ actor, animations }, key) {
  actor.updateMatrixWorld(true)
  const height = new Box3().setFromObject(actor).max.y
  const head = highestBone(actor)
  const headAt = head.getWorldPosition(new Vector3())
  // Before MODEL_TURN the model's front is +Z.
  const mouth = head.worldToLocal(new Vector3(headAt.x, height * MOUTH_HEIGHT, headAt.z + MOUTH_FORWARD))
  const lips = head.worldToLocal(new Vector3(headAt.x, height * MOUTH_HEIGHT, headAt.z + MOUTH_FORWARD + 0.1))
  const hands = ['left', 'right'].map((side) => actor.getObjectByName(timing.hands[key][side]))

  const mixer = new AnimationMixer(actor)
  mixer.clipAction(clipOf({ animations }, 'eat')).play()
  mixer.setTime(timing.eat.grab)
  actor.updateMatrixWorld(true)
  const fists = hands.map((hand) => palm(hand, new Vector3()))
  const hips = findRoot(actor).getWorldPosition(new Vector3())
  mixer.stopAllAction()
  mixer.uncacheRoot(actor)
  return { hands, head, mouth, lips, reach: ((fists[0].z + fists[1].z) / 2 - hips.z) * GOLEM_GROWTH }
}

/** The rook golem picks up the queen and eats her, as in the 1988 game. */
export function QueenMeal({ event, mode, onBlow, onComplete }) {
  const golem = useFighter(event.attacker)
  const queen = useFighter(event.defender)
  const gl = useThree((state) => state.gl)
  const parts = useMemo(() => measureGolem(golem, unitKey(event.attacker)), [golem, event])
  const plan = useMemo(() => planMeal(event, { mode, reach: parts.reach }), [event, mode, parts])
  const controller = useFightPlayback(plan, event.id, onComplete)

  // Everything past the golem's lips is hidden, so she really goes in head first.
  const lipsPlane = useMemo(() => new Plane(new Vector3(0, 1, 0), NOWHERE), [])
  const body = useMemo(() => {
    queen.actor.updateMatrixWorld(true)
    return {
      height: new Box3().setFromObject(queen.actor).max.y,
      waist: findRoot(queen.actor).getWorldPosition(new Vector3()).y + 0.06,
    }
  }, [queen])

  useLayoutEffect(() => {
    const before = gl.localClippingEnabled
    gl.localClippingEnabled = true
    const swapped = []
    queen.actor.traverse((node) => {
      if (!node.isMesh || queen.held.some((prop) => prop.getObjectById(node.id))) return
      const own = node.material.clone()
      own.clippingPlanes = [lipsPlane]
      own.clipShadows = true
      swapped.push([node, node.material, own])
      node.material = own
    })
    return () => {
      gl.localClippingEnabled = before
      for (const [node, original, own] of swapped) {
        node.material = original
        own.dispose()
      }
    }
  }, [gl, queen, lipsPlane])

  const stage = useRef()
  const golemGroup = useRef()
  const queenGroup = useRef()
  const staff = useRef(null)
  const bites = useRef(0)
  const [actions, setActions] = useState(() => {
    const pose = mealPose(plan, 0)
    return { attacker: pose.attacker.action, defender: pose.defender.action }
  })

  const placeQueen = (pose) => {
    const group = queenGroup.current
    group.visible = pose.visible
    group.quaternion.setFromAxisAngle(UP, pose.yaw)
    group.scale.setScalar(1)
    const standing = new Vector3(plan.target[0], BOARD_SURFACE_Y, plan.target[2])
    if (pose.held === 0) {
      group.position.copy(standing)
      return
    }
    golemGroup.current.updateMatrixWorld(true)
    const fists = palm(parts.hands[0], new Vector3()).add(palm(parts.hands[1], new Vector3())).divideScalar(2)
    const mouth = parts.head.localToWorld(parts.mouth.clone())
    const outward = parts.head.localToWorld(parts.lips.clone()).sub(mouth).normalize()

    // Tip her head from straight up, over towards the golem, until it points into the mouth.
    const ahead = new Vector3(0, 0, -1).applyAxisAngle(UP, pose.yaw)
    const into = Math.atan2(-outward.dot(ahead), -outward.y)
    const angle = (into < 0 ? into + 2 * Math.PI : into) * pose.tipped
    group.quaternion.multiply(new Quaternion().setFromAxisAngle(RIGHT, -angle))
    const along = UP.clone().applyQuaternion(group.quaternion)

    const scale = 1 - SQUEEZE * pose.tipped
    group.scale.setScalar(scale)
    // Her waist sits in the fists; at the mouth, the part eaten so far decides.
    const left = (body.height * (1 - pose.swallowed) - body.waist) * scale
    const waist = fists.lerp(mouth.clone().addScaledVector(along, -left), pose.tipped)
    waist.lerpVectors(standing.clone().addScaledVector(UP, body.waist), waist, pose.held)
    group.position.copy(waist).addScaledVector(along, -body.waist * scale)
    if (pose.tipped === 1) lipsPlane.setFromNormalAndCoplanarPoint(outward, mouth)
  }

  /** Her staff clatters to the floor when she is grabbed, and sinks away at the end. */
  const placeStaff = (elapsed) => {
    const [prop] = queen.held
    if (!prop || elapsed < plan.grabAt) return
    if (!staff.current) {
      const pivot = new Group()
      stage.current.add(pivot)
      new Box3().setFromObject(prop).getCenter(pivot.position)
      pivot.updateMatrixWorld(true)
      pivot.attach(prop)
      staff.current = { pivot, height: pivot.position.y, side: new Vector3(1, 0, 1).normalize().applyAxisAngle(UP, mealPose(plan, elapsed).defender.yaw) }
      staff.current.from = pivot.position.clone()
    }
    const { pivot, height, side, from } = staff.current
    const time = (elapsed - plan.grabAt) * plan.speed
    const fall = Math.min(1, (time / 0.5) ** 2)
    const sink = Math.max(0, (elapsed - plan.settleAt) / (plan.duration - plan.settleAt))
    pivot.position.copy(from).addScaledVector(side, 0.22 * fall)
    pivot.position.y = height + (BOARD_SURFACE_Y + 0.04 - height) * fall - 0.2 * sink
    pivot.quaternion.setFromAxisAngle(side.clone().cross(UP), -fall * Math.PI * 0.5)
    pivot.visible = sink < 1
  }

  const place = (elapsed) => {
    const pose = mealPose(plan, elapsed)
    const { attacker, defender } = pose
    golemGroup.current.position.set(attacker.position[0], BOARD_SURFACE_Y, attacker.position[2])
    golemGroup.current.rotation.y = attacker.yaw
    golemGroup.current.scale.setScalar(attacker.scale)
    placeStaff(elapsed)
    placeQueen(defender)
    return pose
  }

  // Stand both on their squares before the first frame is drawn.
  useLayoutEffect(() => {
    place(controller.getState().elapsed)
  })

  useEffect(() => () => {
    staff.current = null
  }, [])

  useFrame((_, delta) => {
    if (controller.getState().completed) return
    controller.tick(Math.min(delta, MAX_DELTA))
    const { elapsed, completed } = controller.getState()
    const pose = place(elapsed)
    if (!completed && elapsed >= plan.bitesAt[bites.current]) {
      bites.current += 1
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
        fighter={queen}
        groupRef={queenGroup}
        pinned
        rate={actions.defender === 'struggle' ? 1.3 * plan.speed : plan.speed}
      />
    </group>
  )
}
