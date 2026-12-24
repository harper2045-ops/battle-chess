import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { Vector3 } from 'three'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { LIMBS, capFor, splitLimbs } from '../battle/limbs.js'
import { duelPose, planDuel } from '../battle/signatures.js'
import { MAX_DELTA, useFightPlayback } from '../battle/useFightPlayback.js'
import { clipOf, measurePath, useFighter } from '../battle/useFighter.js'
import { Fighter } from './Fighter.jsx'
import { throwLimb } from './flyingLimb.js'
import { BOARD_SURFACE_Y, WALK_RATE } from './fightStage.js'

const UP = new Vector3(0, 1, 0)
const SINK_DEPTH = 0.7
/**
 * Where each limb comes to lie: squares to the loser's left and ahead of the middle of the
 * square, and the direction it points.
 */
const LANDING = {
  leftArm: { at: [0.3, -0.24], heading: [0.5, -1] },
  rightArm: { at: [-0.32, -0.2], heading: [-0.2, -1] },
  rightLeg: { at: [-0.34, 0.16], heading: [-0.5, 1] },
  leftLeg: { at: [0.34, 0.14], heading: [0.6, 1] },
}

const nodesOf = (root) => {
  const nodes = []
  root.traverse((node) => nodes.push(node))
  return nodes
}

/** Readies the loser's private copy: a body that can shrink, and a spare copy per limb. */
function takeApart({ actor, held }) {
  if (actor.userData.apart) return actor.userData.apart
  const mesh = actor.getObjectByProperty('isSkinnedMesh', true)
  const split = splitLimbs(mesh, held.map((prop) => prop.parent))
  mesh.geometry = split.bodyFor()
  mesh.name = 'body'
  const caps = LIMBS.map((limb) => {
    const cap = capFor(mesh, split.caps[limb])
    cap.name = `cap-${limb}`
    cap.visible = false
    mesh.parent.add(cap)
    return cap
  })
  actor.updateMatrixWorld(true)
  for (const prop of held) {
    const left = actor.worldToLocal(prop.parent.getWorldPosition(new Vector3())).x > 0
    prop.userData.arm = left ? 'leftArm' : 'rightArm'
  }

  const spares = LIMBS.map((limb) => {
    const copy = clone(actor)
    const nodes = nodesOf(copy)
    for (const node of nodes) {
      if (node.name === 'body') node.geometry = split.pieces[limb]
      if (node.name.startsWith('cap-')) node.visible = node.name === `cap-${limb}`
      if (node.userData.arm) node.visible = node.userData.arm === limb
    }
    return { copy, nodes }
  })
  const apart = { mesh, caps, spares, ranges: split.ranges, nodes: nodesOf(actor) }
  actor.userData.apart = apart
  return apart
}

/** One knight takes the other apart, limb by limb, and he won't give up: the 1988 joke. */
export function KnightDuel({ event, mode, onBlow, onComplete }) {
  const winner = useFighter(event.attacker)
  const loser = useFighter(event.defender)
  const plan = useMemo(
    () => planDuel(event, { mode, path: measurePath(winner.actor, clipOf(winner, 'duel')) }),
    [event, mode, winner],
  )
  const apart = useMemo(() => {
    if (!clipOf(loser, 'limbless')) throw new Error('This knight has no limbless clip')
    return takeApart(loser)
  }, [loser])
  const controller = useFightPlayback(plan, event.id, onComplete)

  const stage = useRef()
  const winnerGroup = useRef()
  const loserGroup = useRef()
  const thrown = useRef([])
  const blows = useRef(0)
  const [actions, setActions] = useState(() => {
    const pose = duelPose(plan, 0)
    return { attacker: pose.attacker.action, defender: pose.defender.action }
  })

  const cutOff = (number, yaw) => {
    const limb = LIMBS[number]
    const { mesh, caps, spares, ranges, nodes } = apart
    loserGroup.current.updateMatrixWorld(true)
    const { copy, nodes: twins } = spares[number]
    nodes.forEach((node, index) => {
      twins[index].position.copy(node.position)
      twins[index].quaternion.copy(node.quaternion)
      twins[index].scale.copy(node.scale)
    })
    const { at, heading } = LANDING[limb]
    // At yaw 0 a unit looks along −Z, so its left is −X.
    const turned = ([left, ahead]) => new Vector3(-left, 0, -ahead).applyAxisAngle(UP, yaw)
    const flight = throwLimb({
      limb: copy,
      world: loser.actor.matrixWorld,
      spot: turned(at).add(new Vector3(plan.target[0], 0, plan.target[2])),
      heading: turned(heading).normalize(),
      floor: BOARD_SURFACE_Y,
    })
    stage.current.add(flight.group)
    thrown.current.push(flight)

    mesh.geometry.setDrawRange(...ranges[number + 1])
    caps[number].visible = true
    loser.held.forEach((prop) => { if (prop.userData.arm === limb) prop.visible = false })
  }

  const place = (elapsed) => {
    const pose = duelPose(plan, elapsed)
    const { attacker, defender } = pose
    winnerGroup.current.position.set(attacker.position[0], BOARD_SURFACE_Y, attacker.position[2])
    winnerGroup.current.rotation.y = attacker.yaw
    loserGroup.current.position.set(plan.target[0], BOARD_SURFACE_Y - SINK_DEPTH * defender.sunk, plan.target[2])
    loserGroup.current.rotation.y = defender.yaw
    loserGroup.current.visible = defender.sunk < 1
    while (thrown.current.length < defender.lost) cutOff(thrown.current.length, defender.yaw)
    thrown.current.forEach((flight, index) => {
      flight.place((elapsed - plan.cutsAt[index]) * plan.speed, defender.sunk)
    })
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
        fighter={winner}
        groupRef={winnerGroup}
        pinned
        rate={actions.attacker === 'walk' ? WALK_RATE * plan.walkSpeed : plan.speed}
      />
      <Fighter
        action={actions.defender}
        fighter={loser}
        groupRef={loserGroup}
        rate={plan.speed}
      />
    </group>
  )
}
