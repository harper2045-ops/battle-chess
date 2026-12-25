import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { Vector3 } from 'three'
import { hasBrawl } from '../battle/brawls.js'
import fightTiming from '../battle/fightTiming.json'
import { battlePose, planBattle } from '../battle/planBattle.js'
import { signatureFor } from '../battle/signatures.js'
import { unitKey } from '../battle/units.js'
import { useCues } from '../battle/useCues.js'
import { MAX_DELTA, useFightPlayback } from '../battle/useFightPlayback.js'
import { clipOf, findRoot, measureFall, measurePath, useFighter } from '../battle/useFighter.js'
import { BishopShot } from './BishopShot.jsx'
import { Brawl } from './Brawl.jsx'
import { FightGuard } from './FightGuard.jsx'
import { Fighter } from './Fighter.jsx'
import { KnightDuel } from './KnightDuel.jsx'
import { Knighting } from './Knighting.jsx'
import { PawnSmash } from './PawnSmash.jsx'
import { QueenDuel } from './QueenDuel.jsx'
import { QueenMeal } from './QueenMeal.jsx'
import { QueenPutt } from './QueenPutt.jsx'
import { StoneQueen } from './StoneQueen.jsx'
import { palm } from './bodyParts.js'
import { aimStaff, buildSpell, measureStaff, spellPose, staffDirection } from './spell.js'
import { BOARD_SURFACE_Y, WALK_RATE } from './fightStage.js'

/** From the hips up to the chest, in squares. */
const CHEST = 0.16

/** The queen's fight, and the fallback for all others: walk up, strike, the defender falls. */
function StandardFight({ event, mode, onBlow, onComplete }) {
  const attacker = useFighter(event.attacker)
  const defender = useFighter(event.defender)
  const plan = useMemo(() => {
    return planBattle(event, {
      mode,
      fight: fightTiming[unitKey(event.attacker)],
      path: measurePath(attacker.actor, clipOf(attacker, 'fight')),
      reactions: {
        hit: clipOf(defender, 'hit').duration,
        death: clipOf(defender, 'death').duration,
        fall: measureFall(defender.actor, clipOf(defender, 'death')),
      },
    })
  }, [event, mode, attacker, defender])
  const controller = useFightPlayback(plan, event.id, onComplete)
  const playCues = useCues(plan.cues, onBlow)
  // The queen strikes with a spell instead of a blow.
  const spell = useMemo(() => {
    const [staff] = attacker.held
    if (!plan.castAt || !staff) return null
    staff.updateMatrix()
    staff.updateWorldMatrix(true, false)
    const hand = staff.worldToLocal(palm(staff.parent, new Vector3()))
    const ahead = new Vector3(plan.target[0] - plan.from[0], 0, plan.target[2] - plan.from[2]).normalize()
    return {
      ...buildSpell(event.attacker.color),
      rig: { staff, rest: staff.matrix.clone(), ...measureStaff(staff, hand) },
      ahead,
      chest: findRoot(defender.actor),
    }
  }, [plan, event, attacker, defender])
  useEffect(() => () => spell?.dispose(), [spell])
  const attackerGroup = useRef()
  const defenderGroup = useRef()
  const [actions, setActions] = useState(() => {
    const pose = battlePose(plan, 0)
    return { attacker: pose.attacker.action, defender: pose.defender.action }
  })

  const place = (elapsed) => {
    const pose = battlePose(plan, elapsed)
    for (const [group, at] of [[attackerGroup, pose.attacker], [defenderGroup, pose.defender]]) {
      group.current.position.set(at.position[0], at.position[1] + BOARD_SURFACE_Y, at.position[2])
      group.current.rotation.y = at.yaw
    }
    defenderGroup.current.visible = pose.defender.visible
    if (spell) {
      const casting = spellPose(plan, elapsed)
      const { staff, crystal } = spell.rig
      aimStaff(spell.rig, staffDirection(spell.ahead, casting.thrust), casting.lift)
      const chest = spell.chest.getWorldPosition(new Vector3())
      chest.y += CHEST
      spell.place(casting, staff.localToWorld(crystal.clone()), chest)
    }
    return pose
  }

  // Stand both fighters on their squares before the first frame is drawn.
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
        fighter={attacker}
        groupRef={attackerGroup}
        pinned
        rate={actions.attacker === 'walk' ? WALK_RATE * plan.speed : plan.speed}
        startAt={actions.attacker === 'fight' ? plan.clipStart : 0}
      />
      <Fighter
        action={actions.defender}
        fighter={defender}
        groupRef={defenderGroup}
        rate={plan.speed}
      />
      {spell ? <primitive object={spell.group} /> : null}
    </>
  )
}

const SIGNATURES = { eat: QueenMeal, duel: KnightDuel, smash: PawnSmash, shoot: BishopShot, dub: Knighting, putt: QueenPutt, mirror: StoneQueen, hex: QueenDuel }

/**
 * Plays a capture on the board. A double-click, Space or Esc skips it. A signature fight or a
 * brawl that breaks becomes an ordinary one; if that breaks too, the move just finishes.
 */
export function BoardFight(props) {
  const { event, onComplete } = props
  const ordinary = (
    <FightGuard onFail={() => onComplete(event.id)}>
      <StandardFight {...props} />
    </FightGuard>
  )
  const Story = SIGNATURES[signatureFor(event)] ?? (hasBrawl(event) ? Brawl : null)
  return Story
    ? <FightGuard fallback={ordinary}><Story {...props} /></FightGuard>
    : ordinary
}
