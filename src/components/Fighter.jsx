import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { AnimationMixer, LoopOnce, LoopRepeat, Vector3 } from 'three'
import { MODEL_TURN } from '../battle/units.js'
import { clipOf, findRoot } from '../battle/useFighter.js'
import { MAX_DELTA } from '../battle/useFightPlayback.js'

const CROSSFADE = 0.18
const UP = new Vector3(0, 1, 0)
const LOOPING = new Set(['idle', 'walk', 'struggle'])

/**
 * One fighter. With `pinned`, the hips stay over the group's origin whatever the clip
 * does, because battlePose already moves the group along the clip's own walk.
 */
export function Fighter({ fighter, action, startAt = 0, rate = 1, pinned = false, groupRef }) {
  const { actor } = fighter
  const mixer = useMemo(() => new AnimationMixer(actor), [actor])
  const root = useMemo(() => findRoot(actor), [actor])
  const holder = useRef()
  const playing = useRef(null)

  useLayoutEffect(() => {
    const clip = clipOf(fighter, action)
    if (!clip) return
    const looping = LOOPING.has(action)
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
  }, [action, fighter, mixer, rate, startAt])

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
