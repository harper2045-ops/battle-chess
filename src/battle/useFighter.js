import { useMemo } from 'react'
import { AnimationClip, AnimationMixer, Vector3 } from 'three'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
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

export function clipOf(fighter, name) {
  return AnimationClip.findByName(fighter.animations, name)
}
