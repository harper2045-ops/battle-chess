import { squareToWorld } from './captureAnimation.js'
import { MARCH_SPEED, battleSpeed, mix, mixYaw, smooth, travelAt, yawTowards } from './planBattle.js'
import timing from './signatureTiming.json'

/**
 * One-off fights for one attacker and one victim, as in the 1988 game. So far: the rook
 * golem picks up the queen and eats her, or smashes a pawn's head, and one knight takes another
 * apart, limb by limb, the king shoots the bishop, the bishop knights a knight, the queen
 * putts the golem off the board, the pawn's shield turns the queen to stone, and one queen turns
 * another into a frog.
 * Same idea as planBattle: a timetable, and a pose for any moment of it. Pure maths, no WebGL.
 */

export function signatureFor(event) {
  if (event.attacker.type === 'r' && event.defender.type === 'q') return 'eat'
  if (event.attacker.type === 'n' && event.defender.type === 'n') return 'duel'
  if (event.attacker.type === 'r' && event.defender.type === 'p') return 'smash'
  if (event.attacker.type === 'k' && event.defender.type === 'b') return 'shoot'
  if (event.attacker.type === 'b' && event.defender.type === 'n') return 'dub'
  if (event.attacker.type === 'q' && event.defender.type === 'r') return 'putt'
  if (event.attacker.type === 'p' && event.defender.type === 'q') return 'mirror'
  if (event.attacker.type === 'q' && event.defender.type === 'q') return 'hex'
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

/** Between the queen's middle and the golem's when he reaches for her, in squares. */
export const PUTT_DISTANCE = 0.86
/**
 * Attacking straight along a file, she would hide him from the player once he is small. So she
 * comes at him this far round to her right (radians).
 */
const ROUND = 0.75
/** The golem's size: before the fight, looming over her, and after each spell. */
export const GOLEM_SIZES = [1, 1.25, 0.68, 0.36]
const SHRINK_TIME = 0.4
/** Seconds from the light first gathering to the spell being fired. */
const GATHER_TIME = 0.7
const FADE_TIME = 0.75
/** The golem's flight: seconds in the air, height in squares, turns, and where it ends. */
const FLIGHT_TIME = 1.15
const FLIGHT_HEIGHT = 1.9
const FLIGHT_TURNS = 3
const LANDS_BEYOND = 5.7
/** The table the board lies on (see BoardStage). */
const TABLE_Y = -0.39
/** She turns the staff over and lets it slide to its end, and back. */
const CLUB_AT = 5.62
const CLUB_BACK_AT = 7.85
const CLUB_TIME = 0.35
/** Her swing: seconds, and degrees from straight down, minus to her right. */
const SWING = [[5.7, -150], [6.05, 0], [6.2, -14], [6.35, 0], [6.45, 0], [6.8, -150], [6.9, -150], [7.3, 150]]

/**
 * The queen shrinks the golem twice, then swings her staff and putts him off the board.
 *
 * @param options.ball where her crystal meets the board in the swing, in squares from her
 *   middle: { left, ahead }
 */
export function planPutt(event, { mode = 'full', ball }) {
  if (!Number.isFinite(ball?.left) || !Number.isFinite(ball?.ahead)) throw new Error('Missing ball position')
  const walkSpeed = battleSpeed(mode)
  const speed = walkSpeed * PACE
  const from = squareToWorld(event.from)
  const target = squareToWorld(event.defenderSquare)
  const distance = Math.hypot(target[0] - from[0], target[2] - from[2])
  // Seen from above, with x to the right and z towards the viewer.
  const straight = [(target[0] - from[0]) / distance, (target[2] - from[2]) / distance]
  const round = Math.abs(straight[0]) < 0.5 ? ROUND : 0
  const ahead = [
    straight[0] * Math.cos(round) + straight[1] * Math.sin(round),
    straight[1] * Math.cos(round) - straight[0] * Math.sin(round),
  ]
  const left = [ahead[1], -ahead[0]]
  const stand = [target[0] - ahead[0] * PUTT_DISTANCE, 0, target[2] - ahead[1] * PUTT_DISTANCE]
  const march = Math.hypot(stand[0] - from[0], stand[2] - from[2])
  const startAt = Math.max(TURN_TIME / speed, march / (MARCH_SPEED * walkSpeed))
  const at = (seconds) => startAt + seconds / speed
  const { casts, zaps, charge, putt, duration } = timing.putt
  const tee = [0, 2].map((axis, index) => stand[axis] + ahead[index] * ball.ahead + left[index] * ball.left)
  // He flies to her left until he is well off the board.
  const far = Math.min(...left.map((step, index) =>
    (Math.abs(step) < 1e-6 ? Infinity : (Math.sign(step) * LANDS_BEYOND - tee[index]) / step)))
  const settleAt = at(duration)
  return {
    speed,
    walkSpeed,
    from,
    target,
    to: squareToWorld(event.to),
    stand,
    ahead: [ahead[0], 0, ahead[1]],
    tee: [tee[0], 0, tee[1]],
    landing: [tee[0] + left[0] * far, TABLE_Y, tee[1] + left[1] * far],
    startAt,
    spells: casts.map((cast, index) => ({ chargeAt: at(cast - GATHER_TIME), castAt: at(cast), hitAt: at(zaps[index]) })),
    chargeAt: charge.map(at),
    puttAt: at(putt),
    landsAt: at(putt + FLIGHT_TIME),
    cues: [
      { at: at(0.5), sound: 'r_scold' },
      ...zaps.map((zap) => ({ at: at(zap), sound: 'spell' })),
      { at: at(5.4), sound: 'q_laugh' },
      { at: at(putt), sound: 'bonk' },
      { at: at(putt + FLIGHT_TIME), sound: 'rubble' },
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
 * Queen: action, position, yaw, `club` (0 staff held as usual, 1 by its end, as a golf club)
 * and `swing` (degrees from straight down, minus to her right). Spells: shares
 * for spell.js. Golem: action, position, yaw, scale, `spin` (radians, tumbling), `visible`.
 */
export function puttPose(plan, elapsed) {
  const share = (start, end) => Math.min(1, Math.max(0, (elapsed - start) / (end - start)))
  const during = (start, seconds) => smooth((elapsed - start) / (seconds / plan.speed))
  const at = (seconds) => plan.startAt + seconds / plan.speed
  const forward = yawTowards(plan.stand, plan.target)
  const settle = (elapsed - plan.settleAt) / (plan.duration - plan.settleAt)
  const playing = elapsed >= plan.startAt
  const attacker = {
    action: playing ? 'putt' : 'walk',
    position: mix(plan.from, plan.stand, Math.min(1, elapsed / plan.startAt)),
    yaw: mixYaw(plan.homeYaw.attacker, forward, elapsed / Math.min(0.6, plan.startAt)),
    club: during(at(CLUB_AT), CLUB_TIME) - during(at(CLUB_BACK_AT), CLUB_TIME),
    swing: SWING.slice(1).reduce(
      (angle, [time, next], index) => angle + (next - SWING[index][1]) * during(at(SWING[index][0]), time - SWING[index][0]),
      SWING[0][1],
    ),
  }
  if (settle > 0) {
    attacker.action = settle < 0.85 ? 'walk' : 'idle'
    attacker.position = mix(plan.stand, plan.to, smooth(settle))
    attacker.yaw = mixYaw(forward, plan.homeYaw.attacker, (settle - 0.6) / 0.4)
  }

  const changes = [[plan.startAt, 0.5], ...plan.spells.map(({ hitAt }) => [hitAt, SHRINK_TIME])]
  const flown = share(plan.puttAt, plan.landsAt)
  const position = flown > 0
    ? mix(plan.tee, plan.landing, flown)
    : mix(plan.target, plan.tee, share(...plan.chargeAt))
  position[1] = TABLE_Y * flown + 4 * FLIGHT_HEIGHT * flown * (1 - flown)
  return {
    attacker,
    spells: plan.spells.map(({ chargeAt, castAt, hitAt }) => ({
      charge: share(chargeAt, castAt),
      flight: share(castAt, hitAt),
      burst: share(hitAt, hitAt + FADE_TIME / plan.speed),
    })),
    defender: {
      action: playing ? 'shrunk' : 'idle',
      position,
      yaw: mixYaw(plan.homeYaw.defender, forward + Math.PI, elapsed / Math.min(0.6, plan.startAt)),
      scale: changes.reduce(
        (size, [start, seconds], index) => size + (GOLEM_SIZES[index + 1] - GOLEM_SIZES[index]) * during(start, seconds),
        GOLEM_SIZES[0],
      ),
      spin: flown * FLIGHT_TURNS * 2 * Math.PI,
      visible: elapsed < plan.landsAt,
    },
  }
}

/** From the light first gathering at her staff to the spell being fired. */
const RISE_TIME = 0.75
/** How much further back the pawn stands until he creeps up to poke her, in squares. */
export const WARY = 0.34
/** Seconds the statue rocks after the poke, and how far (radians). */
const ROCK_TIME = 0.9
const ROCK_ANGLE = 0.06

/**
 * The queen's spell bounces off the pawn's shield and turns her to stone. He pokes the statue
 * and it falls to bits.
 *
 * @param options.reach from the pawn's middle to hers when his spear touches her, in squares
 */
export function planMirror(event, { mode = 'full', reach }) {
  if (!Number.isFinite(reach) || reach <= 0) throw new Error('Missing positive reach')
  const walkSpeed = battleSpeed(mode)
  const speed = walkSpeed * PACE
  const from = squareToWorld(event.from)
  const target = squareToWorld(event.defenderSquare)
  const distance = Math.hypot(target[0] - from[0], target[2] - from[2])
  const march = Math.max(0, distance - reach - WARY)
  const startAt = Math.max(TURN_TIME / speed, march / (MARCH_SPEED * walkSpeed))
  const at = (seconds) => startAt + seconds / speed
  const { cast, bounce, struck, creep, nudge, crumble, duration } = timing.mirror
  const settleAt = at(duration)
  return {
    speed,
    walkSpeed,
    from,
    target,
    to: squareToWorld(event.to),
    wait: mix(from, target, march / distance),
    stand: mix(from, target, Math.max(0, distance - reach) / distance),
    startAt,
    creepAt: creep.map(at),
    chargeAt: at(cast - RISE_TIME),
    castAt: at(cast),
    bounceAt: at(bounce),
    struckAt: at(struck),
    nudgeAt: at(nudge),
    crumbleAt: at(crumble),
    cues: [
      { at: at(0.55), sound: 'q_laugh' },
      { at: at(bounce), sound: 'whoosh' },
      { at: at(struck), sound: 'spell' },
      { at: at(struck + 0.1), sound: 'q_hurt' },
      { at: at(nudge), sound: 'tink' },
      { at: at(crumble), sound: 'rubble' },
      { at: at(crumble + 1.3), sound: 'p_laugh' },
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
 * Pawn: action, position, yaw. Spells (shares for spell.js): hers to his shield, then the same
 * light back to her. Queen: action, yaw, `stone` (0 to 1, from her feet up), `rock` (radians),
 * `broken`, and `gone` (0 to 1: the rubble sinking away).
 */
export function mirrorPose(plan, elapsed) {
  const share = (start, end) => Math.min(1, Math.max(0, (elapsed - start) / (end - start)))
  const forward = yawTowards(plan.from, plan.target)
  const settle = (elapsed - plan.settleAt) / (plan.duration - plan.settleAt)
  const playing = elapsed >= plan.startAt
  const attacker = {
    action: playing ? 'mirror' : 'walk',
    position: playing
      ? mix(plan.wait, plan.stand, smooth(share(...plan.creepAt)))
      : mix(plan.from, plan.wait, elapsed / plan.startAt),
    yaw: mixYaw(plan.homeYaw.attacker, forward, elapsed / 0.2),
  }
  if (settle > 0) {
    attacker.action = settle < 0.85 ? 'walk' : 'idle'
    attacker.position = mix(plan.stand, plan.to, smooth(settle))
    attacker.yaw = mixYaw(forward, plan.homeYaw.attacker, (settle - 0.6) / 0.4)
  }
  const flash = 0.35 / plan.speed
  const rocking = share(plan.nudgeAt, plan.nudgeAt + ROCK_TIME / plan.speed)
  return {
    attacker,
    spells: [
      {
        charge: share(plan.chargeAt, plan.castAt),
        flight: share(plan.castAt, plan.bounceAt),
        burst: share(plan.bounceAt, plan.bounceAt + flash),
      },
      {
        charge: elapsed >= plan.bounceAt ? 1 : 0,
        flight: share(plan.bounceAt, plan.struckAt),
        burst: share(plan.struckAt, plan.struckAt + FADE_TIME / plan.speed),
      },
    ],
    defender: {
      action: playing ? 'petrify' : 'idle',
      yaw: mixYaw(plan.homeYaw.defender, forward + Math.PI, elapsed / Math.min(0.6, plan.startAt)),
      stone: share(plan.struckAt + 0.1 / plan.speed, plan.struckAt + 0.9 / plan.speed),
      rock: ROCK_ANGLE * (1 - rocking) * Math.sin(rocking * 6 * Math.PI),
      broken: elapsed >= plan.crumbleAt,
      gone: smooth(share(plan.settleAt - 0.4 / plan.speed, plan.settleAt + 0.3 / plan.speed)),
    },
  }
}

/** How far apart two duelling queens stand, in squares; next to each other they have to make do. */
export const HEX_DISTANCE = 1.3
/** Where their magic meets: seconds into the clip, and -1 (at the winner) to 1 (at the loser). */
const PUSH = [
  [timing.hex.lock, 0], [timing.hex.lock + 0.3, 0], [timing.hex.losing, -0.62], [timing.hex.losing + 0.2, -0.62],
  [timing.hex.even, 0], [timing.hex.even + 0.35, 0.06], [timing.hex.changed, 1],
]
const CROAKS = [5.35, 6.9]
const CROAK_TIME = 0.4
/** The frog's leap when the staff comes down; it is gone at the top. */
const LEAP_TIME = 0.4
const PUFF_TIME = 1

/**
 * Two queens fight with magic. The attacker is nearly beaten, then wins: the other queen
 * becomes a frog, which one stamp of the staff scares into thin air.
 */
export function planHex(event, { mode = 'full' } = {}) {
  const walkSpeed = battleSpeed(mode)
  const speed = walkSpeed * PACE
  const from = squareToWorld(event.from)
  const target = squareToWorld(event.defenderSquare)
  const distance = Math.hypot(target[0] - from[0], target[2] - from[2])
  const march = Math.max(0, distance - HEX_DISTANCE)
  const startAt = Math.max(TURN_TIME / speed, march / (MARCH_SPEED * walkSpeed))
  const at = (seconds) => startAt + seconds / speed
  const { lock, changed, stamp, duration } = timing.hex
  const settleAt = at(duration)
  return {
    speed,
    walkSpeed,
    from,
    target,
    to: squareToWorld(event.to),
    stand: mix(from, target, march / distance),
    startAt,
    gatherAt: at(lock - 0.6),
    lockAt: at(lock),
    push: PUSH.map(([time, place]) => [at(time), place]),
    changedAt: at(changed),
    croaksAt: CROAKS.map(at),
    stampAt: at(stamp),
    goneAt: at(stamp + LEAP_TIME),
    cues: [
      { at: at(lock), sound: 'whoosh' },
      ...Array.from({ length: 6 }, (_, beat) => ({ at: at(lock + 0.1 + beat * 0.44), sound: 'beam' })),
      { at: at(changed), sound: 'spell' },
      { at: at(CROAKS[0]), sound: 'croak' },
      { at: at(6.25), sound: 'q_laugh' },
      { at: at(CROAKS[1]), sound: 'croak' },
      { at: at(stamp), sound: 'bonk' },
      { at: at(stamp + LEAP_TIME), sound: 'whoosh' },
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
 * Attacker: action, position, yaw. Defender: action, yaw, `visible`. Magic: `gather` and
 * `strength` (0 to 1), `push` (see PUSH), `burst` (0 to 1, on the loser). Frog: `visible`,
 * `croak` (0 to 1), `leap` (0 to 1), `puff` (0 to 1, after it has gone).
 */
export function hexPose(plan, elapsed) {
  const share = (start, end) => Math.min(1, Math.max(0, (elapsed - start) / (end - start)))
  const seconds = (time) => time / plan.speed
  const forward = yawTowards(plan.from, plan.target)
  const settle = (elapsed - plan.settleAt) / (plan.duration - plan.settleAt)
  const playing = elapsed >= plan.startAt
  const attacker = {
    action: playing ? 'hex' : 'walk',
    position: mix(plan.from, plan.stand, Math.min(1, elapsed / plan.startAt)),
    yaw: mixYaw(plan.homeYaw.attacker, forward, elapsed / Math.min(0.6, plan.startAt)),
  }
  if (settle > 0) {
    attacker.action = settle < 0.85 ? 'walk' : 'idle'
    attacker.position = mix(plan.stand, plan.to, smooth(settle))
    attacker.yaw = mixYaw(forward, plan.homeYaw.attacker, (settle - 0.6) / 0.4)
  }
  const changed = elapsed >= plan.changedAt
  return {
    attacker,
    defender: {
      action: playing ? 'hexed' : 'idle',
      yaw: mixYaw(plan.homeYaw.defender, forward + Math.PI, elapsed / Math.min(0.6, plan.startAt)),
      visible: !changed,
    },
    magic: {
      gather: share(plan.gatherAt, plan.lockAt),
      strength: changed ? 0 : share(plan.lockAt, plan.lockAt + seconds(0.15)),
      push: plan.push.slice(1).reduce(
        (place, [time, next], index) => place + (next - plan.push[index][1]) * smooth(share(plan.push[index][0], time)),
        plan.push[0][1],
      ),
      burst: share(plan.changedAt, plan.changedAt + seconds(FADE_TIME)),
    },
    frog: {
      visible: changed && elapsed < plan.goneAt,
      croak: Math.max(...plan.croaksAt.map((croak) => Math.sin(Math.PI * share(croak, croak + seconds(CROAK_TIME))))),
      leap: share(plan.stampAt, plan.goneAt),
      puff: share(plan.goneAt, plan.goneAt + seconds(PUFF_TIME)),
    },
  }
}
