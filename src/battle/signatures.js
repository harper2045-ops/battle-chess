import { squareToWorld } from './captureAnimation.js'
import { MARCH_SPEED, battleSpeed, mix, mixYaw, smooth, travelAt, yawTowards } from './planBattle.js'
import timing from './signatureTiming.json'

/**
 * One-off fights for one attacker and one victim, as in the 1988 game. So far: the rook
 * golem picks up the queen and eats her, or smashes a pawn's head, and one knight takes another
 * apart, limb by limb, the king shoots the bishop, and the bishop knights a knight.
 * Same idea as planBattle: a timetable, and a pose for any moment of it. Pure maths, no WebGL.
 */

export function signatureFor(event) {
  if (event.attacker.type === 'r' && event.defender.type === 'q') return 'eat'
  if (event.attacker.type === 'n' && event.defender.type === 'n') return 'duel'
  if (event.attacker.type === 'r' && event.defender.type === 'p') return 'smash'
  if (event.attacker.type === 'k' && event.defender.type === 'b') return 'shoot'
  if (event.attacker.type === 'b' && event.defender.type === 'n') return 'dub'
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
/** Seconds after the last swallow. */
const BURP_AFTER = 0.7

/**
 * @param options.reach how far in front of its own middle the golem's fists close, in
 *   squares at full growth
 */
export function planMeal(event, { mode = 'full', reach }) {
  if (!Number.isFinite(reach) || reach <= 0) throw new Error('Missing positive reach')
  const walkSpeed = battleSpeed(mode)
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
    cues: [
      ...timing.eat.bites.map((bite) => ({ at: at(bite), sound: 'crunch' })),
      { at: at(timing.eat.gulped + BURP_AFTER), sound: 'burp' },
    ],
    settleAt,
    duration: settleAt + 0.8 / speed,
    homeYaw: {
      attacker: event.attacker.color === 'b' ? Math.PI : 0,
      defender: event.defender.color === 'b' ? Math.PI : 0,
    },
  }
}

/** The golem walks up, swells, plays `clip`, and shrinks again as it steps onto the square. */
function golemPose(plan, startAt, clip, elapsed) {
  const forward = yawTowards(plan.from, plan.target)
  const settle = (elapsed - plan.settleAt) / (plan.duration - plan.settleAt)
  const pose = {
    action: clip,
    position: plan.stand,
    yaw: mixYaw(plan.homeYaw.attacker, forward, elapsed / 0.2),
    scale: 1 + (GOLEM_GROWTH - 1)
      * (smooth((elapsed - startAt) / (GROW_TIME / plan.speed)) - smooth(settle)),
  }
  if (elapsed < startAt) {
    pose.action = 'walk'
    pose.position = mix(plan.from, plan.stand, elapsed / startAt)
  } else if (settle > 0) {
    pose.action = settle < 0.85 ? 'walk' : 'idle'
    pose.position = mix(plan.stand, plan.to, smooth(settle))
    pose.yaw = mixYaw(forward, plan.homeYaw.attacker, (settle - 0.6) / 0.4)
  }
  return pose
}

/**
 * Attacker: action, position, yaw, scale. Queen: action, yaw, `held` (0 standing, 1 in the
 * fists), `tipped` (0 upright, 1 head at the golem's mouth), `swallowed` (0 to 1).
 */
export function mealPose(plan, elapsed) {
  const { speed } = plan
  const during = (start, seconds) => smooth((elapsed - start) / (seconds / speed))
  const forward = yawTowards(plan.from, plan.target)

  const swallowed = plan.bitesAt.reduce(
    (sum, bite, index) =>
      sum + (SWALLOWED[index + 1] - SWALLOWED[index]) * during(bite, BITE_TIME),
    0,
  )
  return {
    attacker: golemPose(plan, plan.mealAt, 'eat', elapsed),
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

/** Between the two knights' middles, in squares: the blades reach, the bodies don't touch. */
export const DUEL_DISTANCE = 0.62
/** Seconds the beaten knight and his limbs lie there, and then take to sink away. */
const LIE_TIME = 0.3
const SINK_TIME = 0.6

/** @param options.path how far the winner's clip carries him forward (see planBattle) */
export function planDuel(event, { mode = 'full', path }) {
  const walkSpeed = battleSpeed(mode)
  const speed = walkSpeed * PACE
  const from = squareToWorld(event.from)
  const target = squareToWorld(event.defenderSquare)
  const distance = Math.hypot(target[0] - from[0], target[2] - from[2])
  const march = Math.max(0, distance - DUEL_DISTANCE)
  const duelAt = march / (MARCH_SPEED * walkSpeed)
  const at = (seconds) => duelAt + seconds / speed
  const { clashes, cuts, shove, duration } = timing.duel
  const sinkAt = at(duration + LIE_TIME)
  const settleAt = sinkAt + (SINK_TIME * 0.5) / speed
  return {
    speed,
    walkSpeed,
    from,
    target,
    to: squareToWorld(event.to),
    stand: mix(from, target, march / distance),
    duelAt,
    cutsAt: cuts.map(at),
    path: { step: path.step, offsets: [...path.offsets] },
    cues: [
      { at: at(clashes[0]), sound: 'clash' },
      ...cuts.map((cut) => ({ at: at(cut), sound: 'cut' })),
      { at: at(shove), sound: 'drop' },
    ],
    sinkAt,
    settleAt,
    duration: settleAt + 0.8 / speed,
    homeYaw: {
      attacker: event.attacker.color === 'b' ? Math.PI : 0,
      defender: event.defender.color === 'b' ? Math.PI : 0,
    },
  }
}

/**
 * Winner: action, position, yaw. Loser: action, yaw, `lost` (limbs gone, 0 to 4) and `sunk`
 * (0 on the board, 1 gone).
 */
export function duelPose(plan, elapsed) {
  const { speed } = plan
  const forward = yawTowards(plan.from, plan.target)
  const settle = (elapsed - plan.settleAt) / (plan.duration - plan.settleAt)
  const fighting = elapsed >= plan.duelAt

  let action = fighting ? 'duel' : 'walk'
  let position = mix(plan.from, plan.stand, Math.min(1, elapsed / plan.duelAt))
  if (fighting) {
    const lunge = travelAt(plan.path, (elapsed - plan.duelAt) * speed)
    position = [position[0] - Math.sin(forward) * lunge, position[1], position[2] - Math.cos(forward) * lunge]
  }
  let yaw = mixYaw(plan.homeYaw.attacker, forward, elapsed / 0.2)
  if (settle > 0) {
    action = settle < 0.85 ? 'walk' : 'idle'
    position = mix(plan.stand, plan.to, smooth(settle))
    yaw = mixYaw(forward, plan.homeYaw.attacker, (settle - 0.6) / 0.4)
  }
  return {
    attacker: { action, position, yaw },
    defender: {
      action: fighting ? 'limbless' : 'idle',
      yaw: mixYaw(plan.homeYaw.defender, forward + Math.PI, elapsed / Math.min(0.6, plan.duelAt)),
      lost: plan.cutsAt.filter((cut) => elapsed >= cut).length,
      sunk: smooth((elapsed - plan.sinkAt) / (SINK_TIME / speed)),
    },
  }
}

/** Seconds the blows take to drive the head in, and to flatten him. */
const BONK_TIME = 0.09
const SLAM_TIME = 0.08

/** @param options.reach how far ahead the golem's fist lands, in squares at full growth */
export function planSmash(event, { mode = 'full', reach }) {
  if (!Number.isFinite(reach) || reach <= 0) throw new Error('Missing positive reach')
  const walkSpeed = battleSpeed(mode)
  const speed = walkSpeed * PACE
  const from = squareToWorld(event.from)
  const target = squareToWorld(event.defenderSquare)
  const distance = Math.hypot(target[0] - from[0], target[2] - from[2])
  const march = Math.max(0, distance - reach)
  const smashAt = march / (MARCH_SPEED * walkSpeed)
  const at = (seconds) => smashAt + seconds / speed
  const { pokes, bonk, slam, duration } = timing.smash
  const settleAt = at(duration)
  return {
    speed,
    walkSpeed,
    from,
    target,
    to: squareToWorld(event.to),
    stand: mix(from, target, march / distance),
    smashAt,
    bonkAt: at(bonk),
    slamAt: at(slam),
    cues: [
      { at: at(pokes[0]), sound: 'tink' },
      { at: at(bonk), sound: 'bonk' },
      { at: at(slam), sound: 'slam' },
    ],
    settleAt,
    duration: settleAt + 0.8 / speed,
    homeYaw: {
      attacker: event.attacker.color === 'b' ? Math.PI : 0,
      defender: event.defender.color === 'b' ? Math.PI : 0,
    },
  }
}

/**
 * Attacker as in mealPose. Pawn: action, yaw, `sunken` (0 to 1: helmet driven into his
 * chest), `flat` (0 standing, 1 a pancake) and `gone` (0 to 1: sinking into the board).
 */
export function smashPose(plan, elapsed) {
  const during = (start, seconds) => smooth((elapsed - start) / (seconds / plan.speed))
  const forward = yawTowards(plan.from, plan.target)
  return {
    attacker: golemPose(plan, plan.smashAt, 'smash', elapsed),
    defender: {
      action: elapsed < plan.smashAt ? 'idle' : 'poke',
      yaw: mixYaw(plan.homeYaw.defender, forward + Math.PI, elapsed / Math.min(0.6, Math.max(plan.smashAt, 0.2))),
      sunken: during(plan.bonkAt, BONK_TIME),
      flat: during(plan.slamAt, SLAM_TIME),
      gone: during(plan.settleAt - 0.3 / plan.speed, 0.6),
    },
  }
}

/** Seconds the king takes to turn to the bishop before the show starts. */
const TURN_TIME = 0.3
/** When the mace starts to whirl, and the bishop hits the floor (FLOURISH in the script). */
const FLOURISH = 0.5
const BISHOP_DOWN = 6.4

/** The king fires from his own square; he only walks once the bishop is down. */
export function planShooting(event, { mode = 'full' } = {}) {
  const walkSpeed = battleSpeed(mode)
  const speed = walkSpeed * PACE
  const from = squareToWorld(event.from)
  const target = squareToWorld(event.defenderSquare)
  const distance = Math.hypot(target[0] - from[0], target[2] - from[2])
  const showAt = TURN_TIME / speed
  const at = (seconds) => showAt + seconds / speed
  const { duration, draw, shot, blow, stow } = timing.shoot
  const sinkAt = at(duration)
  const settleAt = sinkAt + (SINK_TIME * 0.5) / speed
  return {
    speed,
    walkSpeed,
    from,
    target,
    to: squareToWorld(event.to),
    showAt,
    drawAt: at(draw),
    shotAt: at(shot),
    blowAt: at(blow),
    stowAt: at(stow),
    cues: [
      { at: at(FLOURISH), sound: 'whoosh' },
      { at: at(shot), sound: 'shot' },
      { at: at(BISHOP_DOWN), sound: 'drop' },
    ],
    sinkAt,
    settleAt,
    // Eased at both ends, so allow more than the plain walking time.
    duration: settleAt + (1.4 * distance) / (MARCH_SPEED * walkSpeed),
    homeYaw: {
      attacker: event.attacker.color === 'b' ? Math.PI : 0,
      defender: event.defender.color === 'b' ? Math.PI : 0,
    },
  }
}

/** King: action, position, yaw, `armed` (pistol in hand). Bishop: action, yaw, `sunk` (0 to 1). */
export function shootingPose(plan, elapsed) {
  const forward = yawTowards(plan.from, plan.target)
  const settle = (elapsed - plan.settleAt) / (plan.duration - plan.settleAt)
  const turning = elapsed / plan.showAt
  const showing = elapsed >= plan.showAt
  return {
    attacker: {
      action: settle > 0.9 || !showing ? 'idle' : settle > 0 ? 'walk' : 'shoot',
      position: mix(plan.from, plan.to, smooth(settle)),
      yaw: settle > 0
        ? mixYaw(forward, plan.homeYaw.attacker, (settle - 0.7) / 0.3)
        : mixYaw(plan.homeYaw.attacker, forward, turning),
      armed: elapsed >= plan.drawAt && elapsed < plan.stowAt,
    },
    defender: {
      action: showing ? 'flourish' : 'idle',
      yaw: mixYaw(plan.homeYaw.defender, forward + Math.PI, turning),
      sunk: smooth((elapsed - plan.sinkAt) / (SINK_TIME / plan.speed)),
    },
  }
}

/** Between the bishop's middle and the kneeling knight's, in squares: the mace reaches his head. */
export const DUB_DISTANCE = 0.57
/** How far into the board each blow has driven him, in squares, and how quickly it does. */
export const DRIVEN = [0, 0.26, 0.56, 1.1]
const DRIVE_TIME = 0.08

/** The bishop dubs a knight, then hammers him into the board like a tent peg. */
export function planKnighting(event, { mode = 'full' } = {}) {
  const walkSpeed = battleSpeed(mode)
  const speed = walkSpeed * PACE
  const from = squareToWorld(event.from)
  const target = squareToWorld(event.defenderSquare)
  const distance = Math.hypot(target[0] - from[0], target[2] - from[2])
  const march = Math.max(0, distance - DUB_DISTANCE)
  const dubAt = Math.max(TURN_TIME / speed, march / (MARCH_SPEED * walkSpeed))
  const at = (seconds) => dubAt + seconds / speed
  const { taps, blows, duration } = timing.dub
  const settleAt = at(duration)
  return {
    speed,
    walkSpeed,
    from,
    target,
    to: squareToWorld(event.to),
    stand: mix(from, target, march / distance),
    dubAt,
    blowsAt: blows.map(at),
    cues: [
      { at: at(taps[0] - 0.75), sound: 'b_bless' },
      { at: at(taps[0]), sound: 'tink' },
      { at: at(blows[0]), sound: 'bonk' },
      { at: at(blows[0] + 0.12), sound: 'n_hurt' },
      { at: at(blows[1]), sound: 'bonk' },
      { at: at(blows[2]), sound: 'slam' },
    ],
    settleAt,
    duration: settleAt + 0.8 / speed,
    homeYaw: {
      attacker: event.attacker.color === 'b' ? Math.PI : 0,
      defender: event.defender.color === 'b' ? Math.PI : 0,
    },
  }
}

/**
 * Bishop: action, position, yaw. Knight: action, yaw, `driven` (squares into the board),
 * `visible`, and `gone` (0 to 1: his sword and shield sinking away).
 */
export function knightingPose(plan, elapsed) {
  const during = (start, seconds) => smooth((elapsed - start) / (seconds / plan.speed))
  const forward = yawTowards(plan.from, plan.target)
  const settle = (elapsed - plan.settleAt) / (plan.duration - plan.settleAt)
  const dubbing = elapsed >= plan.dubAt
  const attacker = {
    action: dubbing ? 'dub' : 'walk',
    position: mix(plan.from, plan.stand, Math.min(1, elapsed / plan.dubAt)),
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
      action: dubbing ? 'kneel' : 'idle',
      yaw: mixYaw(plan.homeYaw.defender, forward + Math.PI, elapsed / Math.min(0.6, plan.dubAt)),
      driven: plan.blowsAt.reduce(
        (sum, blow, index) => sum + (DRIVEN[index + 1] - DRIVEN[index]) * during(blow, DRIVE_TIME),
        0,
      ),
      visible: elapsed < plan.blowsAt.at(-1) + DRIVE_TIME / plan.speed,
      gone: during(plan.settleAt - 0.4 / plan.speed, SINK_TIME),
    },
  }
}
