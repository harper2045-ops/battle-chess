import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { AnimationMixer, Vector3 } from 'three'
import { planPutt, puttPose } from '../battle/signatures.js'
import timing from '../battle/signatureTiming.json'
import { useCues } from '../battle/useCues.js'
import { MAX_DELTA, useFightPlayback } from '../battle/useFightPlayback.js'
import { clipOf, findRoot, useFighter } from '../battle/useFighter.js'
import { Fighter } from './Fighter.jsx'
import { palm } from './bodyParts.js'
import { aimStaff, buildSpell, measureStaff } from './spell.js'
import { BOARD_SURFACE_Y, WALK_RATE } from './fightStage.js'

/** Half the crystal's size, and half the little golem's width: he stands beside it, in squares. */
const CRYSTAL = 0.05
const HALF_GOLEM = 0.1
/** Middle of the golem, for the spell and for his tumbling, in squares at his usual size. */
const MIDDLE = 0.45

/** How far ahead of straight down she holds the club, in radians. */
const CLUB_TILT = 0.66
/** What sticks out behind her hand when she holds the staff by its end. */
const BUTT = 0.07

/** Where the crystal points from her hand, `swing` degrees from straight down. */
function clubDirection(left, ahead, swing) {
  const angle = (swing * Math.PI) / 180
  return left.clone().multiplyScalar(Math.sin(angle))
    .addScaledVector(ahead, Math.cos(angle) * Math.sin(CLUB_TILT))
    .setY(-Math.cos(angle) * Math.cos(CLUB_TILT))
}

/** Turns the staff over in her hand and slides it out along `direction`. `club` is 0 to 1. */
function holdClub(rig, direction, club) {
  aimStaff(rig, direction, club)
  const { staff, slide } = rig
  const hand = staff.parent
  const shift = hand.worldToLocal(staff.getWorldPosition(new Vector3()).addScaledVector(direction, slide * club))
  staff.position.copy(shift)
  staff.updateWorldMatrix(false, true)
}

/**
 * How her staff sits in her hand, how far it must slide for the crystal to touch the board in
 * the swing, and where the golem then has to stand.
 */
function measureSwing({ actor, animations, held: [staff] }) {
  staff.updateMatrix()
  actor.updateMatrixWorld(true)
  const rest = staff.matrix.clone()
  const { crystal, grip } = measureStaff(staff, staff.worldToLocal(palm(staff.parent, new Vector3())))
  const rig = { staff, rest, crystal, grip, slide: 0 }
  const heldAt = staff.localToWorld(grip.clone())
  const reach = staff.localToWorld(crystal.clone()).distanceTo(heldAt)
  const longest = reach + staffBehind(staff, crystal, heldAt) - BUTT

  const mixer = new AnimationMixer(actor)
  mixer.clipAction(clipOf({ animations }, 'putt')).play()
  mixer.setTime(timing.putt.putt)
  actor.updateMatrixWorld(true)
  // Before MODEL_TURN the model's front is +Z and its left +X.
  const down = clubDirection(new Vector3(1, 0, 0), new Vector3(0, 0, 1), 0)
  holdClub(rig, down, 1)
  const end = staff.localToWorld(crystal.clone())
  rig.slide = Math.min(longest - reach, Math.max(0, (end.y - CRYSTAL) / -down.y))
  end.addScaledVector(down, rig.slide).sub(findRoot(actor).getWorldPosition(new Vector3()))
  mixer.stopAllAction()
  mixer.uncacheRoot(actor)
  rest.decompose(staff.position, staff.quaternion, staff.scale)
  return { rig, ball: { left: end.x + HALF_GOLEM, ahead: end.z } }
}

/** How much of the staff there is on the far side of her hand, in squares. */
function staffBehind(staff, crystal, heldAt) {
  const from = staff.localToWorld(crystal.clone())
  const along = heldAt.clone().sub(from).normalize()
  let most = 0
  staff.traverse((node) => {
    if (!node.isMesh) return
    const { position } = node.geometry.attributes
    for (let index = 0; index < position.count; index += 1) {
      const point = new Vector3().fromBufferAttribute(position, index).applyMatrix4(node.matrixWorld)
      most = Math.max(most, point.sub(heldAt).dot(along))
    }
  })
  return most
}

/** The queen shrinks the rook golem twice, then putts him off the board with her staff. */
export function QueenPutt({ event, mode, onBlow, onComplete }) {
  const queen = useFighter(event.attacker)
  const golem = useFighter(event.defender)
  const swing = useMemo(() => {
    if (!clipOf(queen, 'putt')) throw new Error('This queen has no putt clip')
    if (!clipOf(golem, 'shrunk')) throw new Error('This golem has no shrunk clip')
    if (!queen.held.length) throw new Error('This queen has no staff')
    return measureSwing(queen)
  }, [queen, golem])
  const plan = useMemo(() => planPutt(event, { mode, ball: swing.ball }), [event, mode, swing])
  const sides = useMemo(() => {
    const ahead = new Vector3(...plan.ahead)
    return { ahead, left: new Vector3(ahead.z, 0, -ahead.x) }
  }, [plan])
  const controller = useFightPlayback(plan, event.id, onComplete)
  const playCues = useCues(plan.cues, onBlow)
  const spells = useMemo(() => plan.spells.map(() => buildSpell(event.attacker.color)), [plan, event])
  useEffect(() => () => spells.forEach((spell) => spell.dispose()), [spells])

  const queenGroup = useRef()
  const golemGroup = useRef()
  const [actions, setActions] = useState(() => {
    const pose = puttPose(plan, 0)
    return { attacker: pose.attacker.action, defender: pose.defender.action }
  })

  const place = (elapsed) => {
    const pose = puttPose(plan, elapsed)
    const { attacker, defender } = pose
    queenGroup.current.position.set(attacker.position[0], BOARD_SURFACE_Y, attacker.position[2])
    queenGroup.current.rotation.y = attacker.yaw

    // He tumbles about his middle, not his feet.
    const middle = MIDDLE * defender.scale
    const group = golemGroup.current
    group.scale.setScalar(defender.scale)
    group.rotation.set(0, defender.yaw, defender.spin)
    group.position.set(0, -middle, 0).applyEuler(group.rotation)
    group.position.x += defender.position[0]
    group.position.y += defender.position[1] + BOARD_SURFACE_Y + middle
    group.position.z += defender.position[2]
    group.visible = defender.visible

    queenGroup.current.updateMatrixWorld(true)
    const { rig } = swing
    holdClub(rig, clubDirection(sides.left, sides.ahead, attacker.swing), attacker.club)
    const crystal = rig.staff.localToWorld(rig.crystal.clone())
    const chest = new Vector3(defender.position[0], BOARD_SURFACE_Y + middle, defender.position[2])
    spells.forEach((spell, index) => spell.place(pose.spells[index], crystal, chest))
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
        fighter={queen}
        groupRef={queenGroup}
        pinned
        rate={actions.attacker === 'walk' ? WALK_RATE * plan.walkSpeed : plan.speed}
      />
      <Fighter
        action={actions.defender}
        fighter={golem}
        groupRef={golemGroup}
        pinned
        rate={plan.speed}
      />
      {spells.map((spell, index) => <primitive key={index} object={spell.group} />)}
    </>
  )
}
