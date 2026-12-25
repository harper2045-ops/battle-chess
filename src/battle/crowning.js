import { squareToWorld } from './captureAnimation.js'
import { battleSpeed, mixYaw, smooth } from './planBattle.js'
import timing from './signatureTiming.json'

/**
 * The promotion: on the last row the pawn turns round to his own army, kneels, and the piece
 * he becomes rises out of a column of light. Same idea as planBattle: a timetable, and a pose
 * for any moment of it. Pure maths, no WebGL; chess.js has already made the move.
 */

/** Seconds, at Normal speed. */
const TURN_AT = 0.1
const LIGHT_AT = 1.1
const SWAP_AT = 2.15
const RISE_TIME = 0.45
const FADE_TIME = 0.9
const TURN_BACK_AT = 3.5
const TURN_BACK_TIME = 0.5
const DURATION = 4.1
/** How big the new piece is as it appears. */
const BUDDING = 0.7

/** A move or capture event shows a promotion ceremony, unless battles are off. */
export function isCrowning(event, fightsOn) {
  return Boolean(fightsOn && event?.promotion)
}

/** @param event a promoting capture or quiet move event */
export function planCrowning(event, { mode = 'full' } = {}) {
  if (!event.promotion) throw new Error('Nothing to promote to')
  const speed = battleSpeed(mode)
  const { color } = event.attacker ?? event.piece
  const at = (seconds) => seconds / speed
  return {
    speed,
    square: squareToWorld(event.to),
    pawn: { type: 'p', color },
    piece: { type: event.promotion, color },
    homeYaw: color === 'b' ? Math.PI : 0,
    turnAt: at(TURN_AT),
    turnedAt: at(timing.oath.turned),
    lightAt: at(LIGHT_AT),
    swapAt: at(SWAP_AT),
    cues: [{ at: at(LIGHT_AT), sound: 'promotion' }, { at: at(SWAP_AT), sound: 'promoted' }],
    duration: at(DURATION),
  }
}

/**
 * Pawn: yaw, `visible`, `gilt` (0 to 1, how golden he shines). Piece: yaw, `visible`, scale,
 * `gilt`. Light: `beam` (0 to 1, how bright) and `burst` (0 to 1, from the change until faded).
 */
export function crowningPose(plan, elapsed) {
  const { speed } = plan
  const share = (start, end) => Math.min(1, Math.max(0, (elapsed - start) / (end - start)))
  const changed = elapsed >= plan.swapAt
  const facing = plan.homeYaw + Math.PI
  const fade = share(plan.swapAt, plan.swapAt + FADE_TIME / speed)
  const gather = smooth(share(plan.lightAt, plan.swapAt))
  const backAt = TURN_BACK_AT / speed
  return {
    pawn: {
      visible: !changed,
      yaw: mixYaw(plan.homeYaw, facing - 1e-3, smooth(share(plan.turnAt, plan.turnedAt))),
      gilt: gather,
    },
    piece: {
      visible: changed,
      yaw: mixYaw(facing - 1e-3, plan.homeYaw, smooth(share(backAt, backAt + TURN_BACK_TIME / speed))),
      scale: BUDDING + (1 - BUDDING) * smooth(share(plan.swapAt, plan.swapAt + RISE_TIME / speed)),
      gilt: 1 - smooth(fade),
    },
    light: { beam: changed ? (1 - fade) ** 1.5 : gather, burst: fade },
  }
}
