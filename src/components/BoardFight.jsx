import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { AnimationClip, AnimationMixer, LoopOnce, LoopRepeat, Vector3 } from 'three'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import fightTiming from '../battle/fightTiming.json'
import { battlePose, planBattle } from '../battle/planBattle.js'
import { attachProps } from '../battle/propAttach.js'
import { createTheaterController } from '../battle/theaterController.js'
import { MODEL_TURN, unitKey } from '../battle/units.js'
import { useUnit } from '../battle/useUnit.js'
import { hasOpenModal } from '../game/keyboardShortcuts.js'
import { normalizeIvoryActor } from './ivoryNormalize.js'

/** Top of the squares (see FantasyPiece). */
const BOARD_SURFACE_Y = 0.04
const UP = new Vector3(0, 1, 0)
const PATH_STEP = 1 / 30
const CROSSFADE = 0.18
/** Longest step taken in one frame, so a stutter can't skip the blow. */
const MAX_DELTA = 0.1
/** The walk clip's own pace is a stroll; the march is brisker. */
const WALK_RATE = 1.7

function findRoot(actor) {
  return actor.getObjectByProperty('isBone', true)
}

function useFighter(piece) {
  const { scene, animations, props, propScenes } = useUnit(piece)
  const actor = useMemo(() => {
    const instance = clone(scene)
    normalizeIvoryActor(instance, piece.type)
    attachProps(instance, props, propScenes)
    // Skinned bounds don't follow the clip's root motion, so never cull a fighter.
    instance.traverse((node) => { node.frustumCulled = false })
    return instance
  }, [scene, piece.type, props, propScenes])
  return useMemo(() => ({ actor, animations }), [actor, animations])
}

/** How far the clip carries the hips forward (squares), sampled on a throwaway mixer. */
function measurePath(actor, clip) {
  const root = findRoot(actor)
  const mixer = new AnimationMixer(actor)
  mixer.clipAction(clip).play()
  const offsets = []
  for (let time = 0; time < clip.duration + PATH_STEP; time += PATH_STEP) {
    mixer.setTime(Math.min(time, clip.duration - 1e-4))
    actor.updateMatrixWorld(true)
    // Before MODEL_TURN the model's front is +Z.
    offsets.push(root.getWorldPosition(new Vector3()).z)
  }
  mixer.stopAllAction()
  mixer.uncacheRoot(actor)
  return { step: PATH_STEP, offsets: offsets.map((value) => value - offsets[0]) }
}

/**
 * One fighter. With `pinned`, the hips stay over the group's origin whatever the clip
 * does, because battlePose already moves the group along the clip's own walk.
 */
function Fighter({ fighter, action, startAt = 0, rate = 1, pinned = false, groupRef }) {
  const { actor, animations } = fighter
  const mixer = useMemo(() => new AnimationMixer(actor), [actor])
  const root = useMemo(() => findRoot(actor), [actor])
  const holder = useRef()
  const playing = useRef(null)

  useLayoutEffect(() => {
    const clip = AnimationClip.findByName(animations, action)
    if (!clip) return
    const looping = action === 'idle' || action === 'walk'
    const next = mixer.clipAction(clip)
    next.reset()
    next.time = startAt
    next.timeScale = rate
    next.clampWhenFinished = !looping
    next.setLoop(looping ? LoopRepeat : LoopOnce, looping ? Infinity : 1)
    if (playing.current && playing.current !== next) {
      playing.current.fadeOut(CROSSFADE)
      next.fadeIn(CROSSFADE)
    }
    next.play()
    playing.current = next
  }, [action, animations, mixer, rate, startAt])

  useEffect(() => () => {
    mixer.stopAllAction()
    playing.current = null
  }, [mixer])

  useFrame((_, delta) => {
    mixer.update(Math.min(delta, MAX_DELTA))
    if (!pinned || !root) return
    holder.current.position.set(0, 0, 0)
    holder.current.updateWorldMatrix(true, true)
    const hips = holder.current.worldToLocal(root.getWorldPosition(new Vector3()))
    holder.current.position.set(-hips.x, 0, -hips.z).applyAxisAngle(UP, MODEL_TURN)
  })

  return (
    <group ref={groupRef}>
      <group ref={holder} rotation-y={MODEL_TURN}>
        <primitive object={actor} dispose={null} />
      </group>
    </group>
  )
}

/** Plays a capture on the board. Click, Space or Esc skips it. */
export function BoardFight({ event, mode, onBlow, onComplete }) {
  const attacker = useFighter(event.attacker)
  const defender = useFighter(event.defender)
  const plan = useMemo(() => {
    const clip = (fighter, name) => AnimationClip.findByName(fighter.animations, name)
    return planBattle(event, {
      mode,
      fight: fightTiming[unitKey(event.attacker)],
      path: measurePath(attacker.actor, clip(attacker, 'fight')),
      reactions: {
        hit: clip(defender, 'hit').duration,
        death: clip(defender, 'death').duration,
      },
    })
  }, [event, mode, attacker, defender])
  const controller = useMemo(
    () => createTheaterController({
      duration: plan.duration,
      onComplete: () => onComplete(event.id),
    }),
    [plan, event.id, onComplete],
  )
  const attackerGroup = useRef()
  const defenderGroup = useRef()
  const struck = useRef(false)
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
    return pose
  }

  // Stand both fighters on their squares before the first frame is drawn.
  useLayoutEffect(() => {
    place(controller.getState().elapsed)
  })

  useEffect(() => {
    controller.mount()
    const skip = () => {
      if (!hasOpenModal(document)) controller.skip()
    }
    const onKeyDown = (keyEvent) => {
      if (keyEvent.code !== 'Space' && keyEvent.code !== 'Escape') return
      if (hasOpenModal(document)) return
      keyEvent.preventDefault()
      keyEvent.stopPropagation()
      controller.skip()
    }
    const canvas = document.querySelector('.chess-board-3d canvas')
    canvas?.addEventListener('click', skip)
    window.addEventListener('keydown', onKeyDown, true)
    return () => {
      canvas?.removeEventListener('click', skip)
      window.removeEventListener('keydown', onKeyDown, true)
      controller.unmount()
    }
  }, [controller])

  useFrame((_, delta) => {
    if (controller.getState().completed) return
    controller.tick(Math.min(delta, MAX_DELTA))
    const { elapsed, completed } = controller.getState()
    const pose = place(elapsed)
    if (!struck.current && !completed && elapsed >= plan.hitAt) {
      struck.current = true
      onBlow?.()
    }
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
    </>
  )
}
