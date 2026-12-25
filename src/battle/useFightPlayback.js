import { useEffect, useMemo } from 'react'
import { hasOpenModal } from '../game/keyboardShortcuts.js'
import { createTheaterController } from './theaterController.js'

/** Longest step taken in one frame, so a stutter can't skip the blow. */
export const MAX_DELTA = 0.1

/** A double-click on the target square must not skip the fight it starts. */
export const SKIP_CLICKS_AFTER = 1

/** Runs a fight's clock, once, and lets a double-click, Space or Esc skip it. */
export function useFightPlayback(plan, eventId, onComplete) {
  const controller = useMemo(
    () => createTheaterController({
      duration: plan.duration,
      onComplete: () => onComplete(eventId),
    }),
    [plan, eventId, onComplete],
  )

  useEffect(() => {
    controller.mount()
    const skip = () => {
      if (!hasOpenModal(document)) controller.skip()
    }
    const onDoubleClick = () => {
      if (controller.getState().elapsed >= SKIP_CLICKS_AFTER) skip()
    }
    const onKeyDown = (keyEvent) => {
      if (keyEvent.code !== 'Space' && keyEvent.code !== 'Escape') return
      if (hasOpenModal(document)) return
      keyEvent.preventDefault()
      keyEvent.stopPropagation()
      controller.skip()
    }
    const canvas = document.querySelector('.chess-board-3d canvas')
    canvas?.addEventListener('dblclick', onDoubleClick)
    window.addEventListener('keydown', onKeyDown, true)
    return () => {
      canvas?.removeEventListener('dblclick', onDoubleClick)
      window.removeEventListener('keydown', onKeyDown, true)
      controller.unmount()
    }
  }, [controller])

  return controller
}
