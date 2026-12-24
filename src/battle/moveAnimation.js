import { squareToWorld } from './captureAnimation.js'
import { yawTowards } from './planBattle.js'

/** A walk, not a slide: pieces march to their square as in the 1988 game. */
export const quietMoveBaseMs = 350
export const quietMovePerSquareMs = 520

/** Steady pace with a short start and stop. */
function marchEase(t) {
  const ramp = 0.12
  const peak = 1 / (1 - ramp)
  if (t < ramp) return (peak * t * t) / (2 * ramp)
  if (t > 1 - ramp) return 1 - (peak * (1 - t) * (1 - t)) / (2 * ramp)
  return peak * (t - ramp / 2)
}

/** How close a passer-by comes before a standing piece makes room (squares). */
const PASSING_ROOM = 0.7

/** Resting face: white toward -Z (up-board), black toward +Z. */
export function restingYaw(color) {
  return color === 'b' ? Math.PI : 0
}

/**
 * World yaw so model forward (-Z at yaw 0) points toward the destination.
 * Settles back to team facing near arrival.
 */
export function getQuietMoveYaw(event, progress, color) {
  const settle = restingYaw(color)
  const t = Math.max(0, Math.min(1, progress))
  if (t >= 0.97) return settle

  const from = squareToWorld(event.from)
  const to = squareToWorld(event.to)
  const dx = to[0] - from[0]
  const dz = to[2] - from[2]
  if (Math.hypot(dx, dz) < 1e-6) return settle

  // Units face -Z at rotation-y 0 (white's home facing).
  return yawTowards(from, to)
}

/** Chebyshev steps for sliders; euclidean for knights so jumps aren't too slow. */
export function quietMoveDistance(from, to) {
  const df = Math.abs(from.charCodeAt(0) - to.charCodeAt(0))
  const dr = Math.abs(Number(from[1]) - Number(to[1]))
  if (df > 0 && dr > 0 && df !== dr) {
    // Knight (or other non-diagonal/orthogonal) — use hypot.
    return Math.hypot(df, dr)
  }
  return Math.max(df, dr, 1)
}

export function quietMoveDuration(from, to, reducedMotion = false) {
  if (reducedMotion) return 80
  return quietMoveBaseMs + quietMoveDistance(from, to) * quietMovePerSquareMs
}

export function getQuietMoveAction(progress, reducedMotion = false) {
  if (reducedMotion) return 'idle'
  const t = Math.max(0, Math.min(1, progress))
  // Brief idle settle on arrival so the LoopRepeat walk doesn't freeze mid-stride.
  if (t >= 0.97) return 'idle'
  return 'walk'
}

/** World-space position on a quiet march. Everyone walks, knights included. */
export function getQuietMovePose(event, progress) {
  const t = marchEase(Math.max(0, Math.min(1, progress)))
  const from = squareToWorld(event.from)
  const to = squareToWorld(event.to)
  return [from[0] + (to[0] - from[0]) * t, 0, from[2] + (to[2] - from[2]) * t]
}

/**
 * How far a piece on `square` steps aside, [x, z], while another walks from→to. Only
 * knights ever pass between standing pieces, so in practice this is their path.
 */
export function stepAside(square, from, to) {
  if (square === from || square === to) return [0, 0]
  const [ax, , az] = squareToWorld(from)
  const [bx, , bz] = squareToWorld(to)
  const [px, , pz] = squareToWorld(square)
  const length = Math.hypot(bx - ax, bz - az)
  if (length < 1e-6) return [0, 0]
  const ux = (bx - ax) / length
  const uz = (bz - az) / length
  const along = (px - ax) * ux + (pz - az) * uz
  if (along <= 0 || along >= length) return [0, 0]
  // Signed distance to the side of the path.
  const side = (px - ax) * -uz + (pz - az) * ux
  const room = PASSING_ROOM - Math.abs(side)
  if (room <= 0) return [0, 0]
  const push = Math.sign(side) * room
  return [-uz * push, ux * push]
}
