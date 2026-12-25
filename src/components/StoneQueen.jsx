import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { AnimationMixer, Box3, Vector3 } from 'three'
import { mirrorPose, planMirror } from '../battle/signatures.js'
import timing from '../battle/signatureTiming.json'
import { useCues } from '../battle/useCues.js'
import { MAX_DELTA, useFightPlayback } from '../battle/useFightPlayback.js'
import { clipOf, findRoot, useFighter } from '../battle/useFighter.js'
import { Fighter } from './Fighter.jsx'
import { palm } from './bodyParts.js'
import { buildSpell, measureStaff } from './spell.js'
import { shatter, stoneSkin } from './stone.js'
import { BOARD_SURFACE_Y, WALK_RATE } from './fightStage.js'

/** From the queen's middle to the front of her skirts, and to her chest, in squares. */
const HALF_QUEEN = 0.13
const CHEST = 0.62
/** How high the stone has to climb: her crystal is the last to go. */
const TALLEST = 1.35

/** How far ahead of his hips the point of the pawn's spear is when he pokes, in squares. */
function measureReach({ actor, animations, held }) {
  const spear = held.find((prop) => /spear/.test(prop.name))
  if (!spear) throw new Error('This pawn has no spear')
  const mixer = new AnimationMixer(actor)
  mixer.clipAction(clipOf({ animations }, 'mirror')).play()
  mixer.setTime(timing.mirror.nudge)
  actor.updateMatrixWorld(true)
  // Before MODEL_TURN the model's front is +Z.
  const point = new Box3().setFromObject(spear, true).max.z
  const hips = findRoot(actor).getWorldPosition(new Vector3()).z
  mixer.stopAllAction()
  mixer.uncacheRoot(actor)
  return point - hips + HALF_QUEEN
}

/** The queen's own spell bounces off a pawn's shield; he pokes the statue and it falls to bits. */
export function StoneQueen({ event, mode, onBlow, onComplete }) {
  const pawn = useFighter(event.attacker)
  const queen = useFighter(event.defender)
  const plan = useMemo(() => {
    if (!clipOf(pawn, 'mirror')) throw new Error('This pawn has no mirror clip')
    if (!clipOf(queen, 'petrify')) throw new Error('This queen has no petrify clip')
    return planMirror(event, { mode, reach: measureReach(pawn) })
  }, [event, mode, pawn, queen])
  const staff = useMemo(() => {
    const [prop] = queen.held
    if (!prop) throw new Error('This queen has no staff')
    queen.actor.updateMatrixWorld(true)
    return { prop, crystal: measureStaff(prop, prop.worldToLocal(palm(prop.parent, new Vector3()))).crystal }
  }, [queen])
  const shield = useMemo(() => {
    const prop = pawn.held.find(({ name }) => /shield/.test(name))
    if (!prop) throw new Error('This pawn has no shield')
    return prop
  }, [pawn])
  const controller = useFightPlayback(plan, event.id, onComplete)
  const playCues = useCues(plan.cues, onBlow)
  const spells = useMemo(() => [0, 1].map(() => buildSpell(event.defender.color)), [event])
  useEffect(() => () => spells.forEach((spell) => spell.dispose()), [spells])
  const skin = useMemo(() => stoneSkin(queen.actor, event.defender.color), [queen, event])
  useEffect(() => () => skin.dispose(), [skin])

  const stage = useRef()
  const pawnGroup = useRef()
  const queenGroup = useRef()
  const rubble = useRef(null)
  useEffect(() => () => rubble.current?.dispose(), [])
  const [actions, setActions] = useState(() => {
    const pose = mirrorPose(plan, 0)
    return { attacker: pose.attacker.action, defender: pose.defender.action }
  })

  const place = (elapsed) => {
    const pose = mirrorPose(plan, elapsed)
    const { attacker, defender } = pose
    pawnGroup.current.position.set(attacker.position[0], BOARD_SURFACE_Y, attacker.position[2])
    pawnGroup.current.rotation.y = attacker.yaw
    queenGroup.current.position.set(plan.target[0], BOARD_SURFACE_Y, plan.target[2])
    queenGroup.current.rotation.set(0, defender.yaw, defender.rock)
    skin.level(BOARD_SURFACE_Y + (defender.stone < 1 ? TALLEST * defender.stone - 0.06 : 100))

    if (defender.broken && !rubble.current) {
      rubble.current = shatter({ actor: queen.actor, target: plan.target, floor: BOARD_SURFACE_Y })
      stage.current.add(rubble.current.group)
    }
    queenGroup.current.visible = !defender.broken
    rubble.current?.place((elapsed - plan.crumbleAt) * plan.speed, defender.gone)

    pawnGroup.current.updateMatrixWorld(true)
    queenGroup.current.updateMatrixWorld(true)
    const crystal = staff.prop.localToWorld(staff.crystal.clone())
    const guard = new Box3().setFromObject(shield).getCenter(new Vector3())
    const chest = new Vector3(plan.target[0], BOARD_SURFACE_Y + CHEST, plan.target[2])
    spells[0].place(pose.spells[0], crystal, guard)
    spells[1].place(pose.spells[1], guard, chest)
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
        fighter={pawn}
        groupRef={pawnGroup}
        pinned
        rate={actions.attacker === 'walk' ? WALK_RATE * plan.walkSpeed : plan.speed}
      />
      <Fighter
        action={actions.defender}
        fighter={queen}
        groupRef={queenGroup}
        pinned
        rate={plan.speed}
      />
      {spells.map((spell, index) => <primitive key={index} object={spell.group} />)}
    </group>
  )
}
