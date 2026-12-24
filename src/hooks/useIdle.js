import { useEffect, useState } from 'react'

const WAKE_EVENTS = ['pointermove', 'pointerdown', 'keydown']

/** True once nobody has moved the pointer or pressed a key for `delay` ms. */
export function useIdle(delay) {
  const [idle, setIdle] = useState(false)

  useEffect(() => {
    let timer
    const wake = () => {
      setIdle(false)
      clearTimeout(timer)
      timer = setTimeout(() => setIdle(true), delay)
    }
    wake()
    WAKE_EVENTS.forEach((name) => window.addEventListener(name, wake))
    return () => {
      clearTimeout(timer)
      WAKE_EVENTS.forEach((name) => window.removeEventListener(name, wake))
    }
  }, [delay])

  return idle
}
