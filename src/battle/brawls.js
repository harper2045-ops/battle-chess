import { FALL_SOUND } from './battleSounds.js'
import timing from './brawlTiming.json'
import { squareToWorld } from './captureAnimation.js'
import { MARCH_SPEED, battleSpeed, mix, mixYaw, smooth, yawTowards } from './planBattle.js'

/**
 * The everyday fights: a short story per attacker (scripts/assets/make_brawls.py), acted out
 * by two clips on one clock, `brawl` for the winner and `vs_<winner>` for the loser. The
 * queen has none, because she casts a spell. Same idea as planBattle; pure maths, no WebGL.
 */

/** Played a little slower than animated, so nobody misses the jokes. */
const PACE = 0.9
/** Both fighters get at least this long to face each other. */
const TURN_TIME = 0.3
const SINK_TIME = 0.6

export function hasBrawl(event) {
  return event.attacker.type in timing
}

export function planBrawl(event, { mode = 'full' } = {}) {
  const story = timing[event.attacker.type]
  if (!story) throw new Error(`No brawl for ${event.attacker.type}`)
  const walkSpeed = battleSpeed(mode)
  const speed = walkSpeed * PACE
  const from = squareToWorld(event.from)
  const target = squareToWorld(event.defenderSquare)
  const distance = Math.hypot(target[0] - from[0], target[2] - from[2])
  const march = Math.max(0, distance - story.distance)
  const brawlAt = Math.max(TURN_TIME, march / MARCH_SPEED) / walkSpeed
  const at = (seconds) => brawlAt + seconds / speed
  const settleAt = at(story.duration)
  return {
    speed,
    walkSpeed,
    from,
    target,
    to: squareToWorld(event.to),
    stand: mix(from, target, march / distance),
    victimClip: `vs_${event.attacker.type}`,
    brawlAt,
    cues: story.cues.map(([seconds, sound]) => ({
      at: at(seconds),
      sound: soundFor(sound, event),
    })),
    // Gone just before the winner walks over the square.
    sinkAt: settleAt - SINK_TIME / speed,
    settleAt,
    duration: settleAt + 0.8 / speed,
    homeYaw: {
      attacker: event.attacker.color === 'b' ? Math.PI : 0,
      defender: event.defender.color === 'b' ? Math.PI : 0,
    },
  }
}

/** "winner:hurt" becomes that piece's own cry, "down" the loser's own fall. */
function soundFor(sound, event) {
  if (sound === 'down') return FALL_SOUND[event.defender.type]
  const [who, cry] = sound.split(':')
  if (!cry) return sound
  return `${(who === 'winner' ? event.attacker : event.defender).type}_${cry}`
}

/** Winner: action, position, yaw. Loser: action, yaw and `sunk` (0 on the board, 1 gone). */
export function brawlPose(plan, elapsed) {
  const forward = yawTowards(plan.from, plan.target)
  const settle = (elapsed - plan.settleAt) / (plan.duration - plan.settleAt)
  const fighting = elapsed >= plan.brawlAt
  const attacker = {
    action: fighting ? 'brawl' : 'walk',
    position: mix(plan.from, plan.stand, Math.min(1, elapsed / plan.brawlAt)),
    yaw: mixYaw(plan.homeYaw.attacker, forward, elapsed / 0.2),
  }
  if (settle > 0) {
    attacker.action = settle < 0.85 ? 'walk' : 'idle'
    attacker.position = mix(plan.stand, plan.to, smooth(settle))
    attacker.yaw = mixYaw(forward, plan.homeYaw.attacker, (settle - 0.6) / 0.4)
  }
  return {
    attacker,
    defender: {
      action: fighting ? plan.victimClip : 'idle',
      yaw: mixYaw(plan.homeYaw.defender, forward + Math.PI, elapsed / Math.min(0.6, plan.brawlAt)),
      sunk: smooth((elapsed - plan.sinkAt) / (SINK_TIME / plan.speed)),
    },
  }
}
