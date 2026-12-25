import { BLOW_SOUND, FALL_SOUND } from './battleSounds.js'
import { squareToWorld } from './captureAnimation.js'

/**
 * A capture fight, played on the board itself as in the 1988 game: the attacker walks up
 * to the defender, strikes, the defender falls and vanishes, and the attacker walks onto
 * the square. planBattle turns a capture into a timetable; battlePose says where both
 * fighters stand at any moment of it. Pure maths, no WebGL.
 */

/**
 * Gap between the two fighters' centres when the blow lands, in squares. Longer weapons
 * stand a little further off.
 */
export const STRIKE_DISTANCE = Object.freeze({
  p: 0.6, // spear
  n: 0.6, // longsword
  b: 0.5, // mace
  r: 0.5, // fists
  q: 0.95, // casts from a distance
  k: 0.65, // greatsword
})

/** How fast each battle setting plays: Normal, Fast and Fastest in the menu. */
export const BATTLE_SPEED = Object.freeze({ full: 1, short: 1.8, fastest: 3 })

export function battleSpeed(mode) {
  if (!Object.hasOwn(BATTLE_SPEED, mode)) throw new Error(`Unknown battle mode: ${mode}`)
  return BATTLE_SPEED[mode]
}
/** Squares per second on the way to the fight and onto the won square. */
export const MARCH_SPEED = 1.7
/** The blow always gets at least this much of its clip, so the wind-up shows. */
const MIN_WINDUP = 1
/** Seconds the queen's spell gathers in her staff, and then flies. */
const CHARGE_TIME = 1
const FLIGHT_TIME = 0.28
/** Seconds the fallen defender lies there, and then takes to sink away. */
const LIE_TIME = 0.35
const SINK_TIME = 0.6
const SINK_DEPTH = 0.7

const clamp01 = (value) => Math.min(1, Math.max(0, value))
export const smooth = (value) => {
  const t = clamp01(value)
  return t * t * (3 - 2 * t)
}
export const mix = (a, b, t) => a.map((value, index) => value + (b[index] - value) * t)

/** Yaw that turns a unit (front along −Z at yaw 0) to look from one point to another. */
export function yawTowards(from, to) {
  return Math.atan2(from[0] - to[0], from[2] - to[2])
}

/** Shortest way round from one yaw to another. */
export function mixYaw(from, to, t) {
  const turn = Math.atan2(Math.sin(to - from), Math.cos(to - from))
  return from + turn * clamp01(t)
}

/** Distance walked `time` seconds into the clip. */
export function travelAt(path, time) {
  const at = clamp01(time / ((path.offsets.length - 1) * path.step)) * (path.offsets.length - 1)
  const index = Math.min(path.offsets.length - 2, Math.floor(at))
  return path.offsets[index] + (path.offsets[index + 1] - path.offsets[index]) * (at - index)
}

/** The path without any step back: up to the blow never past where it lands, then held there. */
function steady(path, hit) {
  const end = travelAt(path, hit)
  let furthest = -Infinity
  const offsets = path.offsets.map((offset, index) => {
    furthest = Math.max(furthest, index * path.step >= hit ? end : Math.min(offset, end))
    return furthest
  })
  return { step: path.step, offsets }
}

function positive(value, name) {
  if (!Number.isFinite(value) || value <= 0) throw new Error(`Missing positive ${name} duration`)
  return value
}

/**
 * @param event capture event (from, to, defenderSquare, attacker, defender)
 * @param options.fight  { duration, hit } of the attacker's fight clip, in seconds
 * @param options.path   { step, offsets }: how far that clip has carried the body forward,
 *                       in squares, every `step` seconds
 * @param options.reactions { hit, death }: lengths of the defender's clips; { fall }: when
 *   in the death clip the body reaches the floor
 */
export function planBattle(event, { mode = 'full', fight, path: walked, reactions }) {
  positive(fight?.duration, 'fight')
  positive(fight?.hit, 'fight hit')
  if (fight.hit >= fight.duration) throw new Error('The blow must land inside the fight clip')

  const path = steady(walked, fight.hit)
  const speed = battleSpeed(mode)
  const from = squareToWorld(event.from)
  const target = squareToWorld(event.defenderSquare)
  const distance = Math.hypot(target[0] - from[0], target[2] - from[2])
  const gap = distance - STRIKE_DISTANCE[event.attacker.type]
  const reach = travelAt(path, fight.hit)

  // Far away: walk first, then play the whole clip. Close by: join the clip part-way
  // through its own walk-in, where just the right distance is left.
  const march = Math.max(0, gap - reach)
  let clipStart = 0
  if (march === 0) {
    const latest = Math.max(0, fight.hit - MIN_WINDUP)
    while (clipStart < latest && reach - travelAt(path, clipStart) > gap) clipStart += path.step
    clipStart = Math.min(clipStart, latest)
  }

  const fightAt = march / (MARCH_SPEED * speed)
  // Every weapon hits when it is thrust; the queen's spell still has to get there.
  const castAt = fightAt + (fight.hit - clipStart) / speed
  const casts = event.attacker.type === 'q'
  const hitAt = castAt + (casts ? FLIGHT_TIME / speed : 0)
  const deathAt = hitAt + Math.min(0.6, positive(reactions?.hit, 'hit') * 0.5) / speed
  const sinkAt = deathAt + (Math.min(1.9, positive(reactions?.death, 'death')) + LIE_TIME) / speed
  const settleAt = Math.max(
    fightAt + (fight.duration - clipStart) / speed,
    sinkAt + (SINK_TIME * 0.5) / speed,
  )

  return {
    speed,
    march,
    clipStart,
    fightAt,
    ...(casts && { chargeAt: Math.max(0, castAt - CHARGE_TIME / speed), castAt }),
    hitAt,
    deathAt,
    sinkAt,
    settleAt,
    duration: settleAt + 0.8 / speed,
    gap,
    fight: { duration: fight.duration, hit: fight.hit },
    path: { step: path.step, offsets: [...path.offsets] },
    cues: [
      { at: hitAt, sound: BLOW_SOUND[event.attacker.type] },
      { at: deathAt + (reactions.fall ?? reactions.death * 0.6) / speed, sound: FALL_SOUND[event.defender.type] },
    ],
    from,
    target,
    to: squareToWorld(event.to),
    homeYaw: {
      attacker: event.attacker.color === 'b' ? Math.PI : 0,
      defender: event.defender.color === 'b' ? Math.PI : 0,
    },
  }
}

/** Where each fighter stands, which way it looks and which clip it plays. */
export function battlePose(plan, elapsed) {
  const { from, target, to, fight, path, speed } = plan
  const along = (distance) => {
    const full = Math.hypot(target[0] - from[0], target[2] - from[2])
    return mix(from, target, distance / full)
  }
  const clipTime = Math.min(
    fight.duration,
    plan.clipStart + Math.max(0, elapsed - plan.fightAt) * speed,
  )
  const forward = yawTowards(from, target)
  const attacker = { action: 'fight', yaw: forward }

  if (elapsed < plan.fightAt) {
    attacker.action = 'walk'
    attacker.position = along(plan.march * (elapsed / plan.fightAt))
  } else {
    // The clip carries the body; the small difference to where the blow must land is
    // spread over the walk-in.
    const walked = travelAt(path, clipTime) - travelAt(path, plan.clipStart)
    const planned = travelAt(path, fight.hit) - travelAt(path, plan.clipStart)
    const correction = plan.gap - plan.march - planned
    const share = clamp01((clipTime - plan.clipStart) / (fight.hit - plan.clipStart))
    const reached = along(plan.march + walked + correction * share)
    const settle = (elapsed - plan.settleAt) / (plan.duration - plan.settleAt)
    attacker.position = mix(reached, to, smooth(settle))
    if (settle > 0) {
      attacker.action = settle < 0.85 ? 'walk' : 'idle'
      attacker.yaw = mixYaw(forward, plan.homeYaw.attacker, (settle - 0.6) / 0.4)
    }
  }
  attacker.yaw = mixYaw(plan.homeYaw.attacker, attacker.yaw, elapsed / 0.2)

  const sink = smooth((elapsed - plan.sinkAt) / (SINK_TIME / speed))
  const defender = {
    action: elapsed < plan.hitAt ? 'idle' : elapsed < plan.deathAt ? 'hit' : 'death',
    // Turns to face the attacker as it closes in.
    yaw: mixYaw(plan.homeYaw.defender, forward + Math.PI, elapsed / Math.min(0.6, plan.hitAt)),
    position: [target[0], -SINK_DEPTH * sink, target[2]],
    visible: sink < 1,
  }

  return { attacker, defender }
}
