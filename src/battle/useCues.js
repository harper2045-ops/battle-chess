import { useCallback, useMemo, useRef } from 'react'
import { scheduleCues } from './battleSounds.js'

/** Returns a function that, given the fight's clock, plays every sound that is due, once. */
export function useCues(cues, onBlow) {
  const schedule = useMemo(() => scheduleCues(cues), [cues])
  const next = useRef(0)
  return useCallback((elapsed) => {
    while (next.current < schedule.length && elapsed >= schedule[next.current].startAt) {
      onBlow?.(schedule[next.current].sound)
      next.current += 1
    }
  }, [schedule, onBlow])
}
