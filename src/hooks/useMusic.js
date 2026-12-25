import { useEffect, useMemo, useState } from 'react'
import { createMusicPlayer } from '../game/music.js'

/** Plays the music for `scene`, softer while `ducked`. Returns [on, setOn]. */
export function useMusic(scene, ducked) {
  const player = useMemo(() => createMusicPlayer(), [])
  const [on, setOn] = useState(() => player.isOn())
  useEffect(() => player.mount(), [player])
  useEffect(() => {
    player.setScene(scene)
    player.setDucked(ducked)
  }, [player, scene, ducked])
  return [on, (next) => setOn(player.setOn(next))]
}
