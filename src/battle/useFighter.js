import { useMemo } from 'react'
import { AnimationClip, AnimationMixer, Vector3 } from 'three'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { highestBone } from '../components/bodyParts.js'
import { normalizeIvoryActor } from '../components/ivoryNormalize.js'
import { attachProps } from './propAttach.js'
import { useUnit } from './useUnit.js'

const PATH_STEP = 1 / 30

export function findRoot(actor) {
  return actor.getObjectByProperty('isBone', true)
}

/** A private copy of a unit for one fight: { actor, animations, held (its weapons) }. */
export function useFighter(piece) {
  const { scene, animations, props, propScenes } = useUnit(piece)
  return useMemo(() => {
    const instance = clone(scene)
    normalizeIvoryActor(instance, piece.type)
    const held = attachProps(instance, props, propScenes)
    // Skinned bounds don't follow the clip's root motion, so never cull a fighter.
    instance.traverse((node) => { node.frustumCulled = false })
    return { actor: instance, animations, held }
  }, [scene, animations, piece.type, props, propScenes])
}

/** How far the clip carries the hips forward (squares), sampled on a throwaway mixer. */
export function measurePath(actor, clip) {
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

/** Seconds into the clip at which the head has come down to the floor: the thud. */
export function measureFall(actor, clip) {
  const head = highestBone(actor)
  const mixer = new AnimationMixer(actor)
  mixer.clipAction(clip).play()
  const heights = []
  for (let time = 0; time < clip.duration; time += PATH_STEP) {
    mixer.setTime(time)
    actor.updateMatrixWorld(true)
    heights.push(head.getWorldPosition(new Vector3()).y)
  }
  mixer.stopAllAction()
  mixer.uncacheRoot(actor)
  const lowest = Math.min(...heights)
  const nearFloor = lowest + 0.12 * (Math.max(...heights) - lowest)
  return heights.findIndex((height) => height <= nearFloor) * PATH_STEP
}

export function clipOf(fighter, name) {
  return AnimationClip.findByName(fighter.animations, name)
}
