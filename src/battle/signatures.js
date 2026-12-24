import { squareToWorld } from './captureAnimation.js'
import { MARCH_SPEED, SHORT_SPEED, mix, mixYaw, smooth, yawTowards } from './planBattle.js'
import timing from './signatureTiming.json'

/**
 * One-off fights for one attacker and one victim, as in the 1988 game. So far: the rook
 * golem picks up the queen and eats her. Same idea as planBattle: a timetable, and a pose
 * for any moment of it. Pure maths, no WebGL.
 */

export function signatureFor(event) {
  if (event.attacker.type === 'r' && event.defender.type === 'q') return 'eat'
  return null
}

/** Signature fights are jokes: played a little slower than animated, so nobody misses them. */
const PACE = 0.8

/** The golem swells while it fights, or it would be no bigger than its dinner. */
export const GOLEM_GROWTH = 1.25
const GROW_TIME = 0.5
/** Share of the queen that is gone after each bite. */
const SWALLOWED = [0, 0.36, 0.68, 1]
/** Seconds it takes to turn her upside down. */
const TIP_TIME = 0.75
const BITE_TIME = 0.16
const GRIP_TIME = 0.2

/**
 * @param options.reach how far in front of its own middle the golem's fists close, in
 *   squares at full growth
 */
export function planMeal(event, { mode = 'full', reach }) {
  if (mode !== 'full' && mode !== 'short') throw new Error(`Unknown battle mode: ${mode}`)
  if (!Number.isFinite(reach) || reach <= 0) throw new Error('Missing positive reach')
  const walkSpeed = mode === 'full' ? 1 : SHORT_SPEED
  const speed = walkSpeed * PACE
  const from = squareToWorld(event.from)
  const target = squareToWorld(event.defenderSquare)
  const distance = Math.hypot(target[0] - from[0], target[2] - from[2])
  const march = Math.max(0, distance - reach)
  const mealAt = march / (MARCH_SPEED * walkSpeed)
  const at = (seconds) => mealAt + seconds / speed
  const settleAt = at(timing.eat.duration)
  return {
    speed,
    walkSpeed,
    from,
    target,
    to: squareToWorld(event.to),
    stand: mix(from, target, march / distance),
    mealAt,
    grabAt: at(timing.eat.grab),
    tippedAt: at(timing.eat.tipped),
    bitesAt: timing.eat.bites.map(at),
    gulpedAt: at(timing.eat.gulped),
    settleAt,
    duration: settleAt + 0.8 / speed,
    homeYaw: {
      attacker: event.attacker.color === 'b' ? Math.PI : 0,
      defender: event.defender.color === 'b' ? Math.PI : 0,
    },
  }
}

/**
 * Attacker: action, position, yaw, scale. Queen: action, yaw, `held` (0 standing, 1 in the
 * fists), `tipped` (0 upright, 1 head at the golem's mouth), `swallowed` (0 to 1).
 */
export function mealPose(plan, elapsed) {
  const { speed } = plan
  const during = (start, seconds) => smooth((elapsed - start) / (seconds / speed))
  const forward = yawTowards(plan.from, plan.target)
  const settle = (elapsed - plan.settleAt) / (plan.duration - plan.settleAt)

  let action = 'eat'
  let position = plan.stand
  let yaw = mixYaw(plan.homeYaw.attacker, forward, elapsed / 0.2)
  if (elapsed < plan.mealAt) {
    action = 'walk'
    position = mix(plan.from, plan.stand, elapsed / plan.mealAt)
  } else if (settle > 0) {
    action = settle < 0.85 ? 'walk' : 'idle'
    position = mix(plan.stand, plan.to, smooth(settle))
    yaw = mixYaw(forward, plan.homeYaw.attacker, (settle - 0.6) / 0.4)
  }

  const swallowed = plan.bitesAt.reduce(
    (sum, bite, index) =>
      sum + (SWALLOWED[index + 1] - SWALLOWED[index]) * during(bite, BITE_TIME),
    0,
  )
  return {
    attacker: {
      action,
      position,
      yaw,
      scale: 1 + (GOLEM_GROWTH - 1) * (during(plan.mealAt, GROW_TIME) - smooth(settle)),
    },
    defender: {
      action: elapsed < plan.grabAt ? 'idle' : 'struggle',
      yaw: mixYaw(plan.homeYaw.defender, forward + Math.PI, elapsed / Math.min(0.6, plan.grabAt)),
      held: during(plan.grabAt, GRIP_TIME),
      tipped: during(plan.tippedAt - TIP_TIME / speed, TIP_TIME),
      swallowed,
      visible: elapsed < plan.gulpedAt,
    },
  }
}
