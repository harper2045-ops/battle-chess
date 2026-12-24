/**
 * The one fixed board view: a 1988-style 3/4 angle from the player's side, pulled back
 * just far enough that the whole board and the back row's heads fit the screen.
 * Presentation-only; plain maths so it can be tested without WebGL.
 */

/** Degrees above the horizon (design: 50–55). */
export const BOARD_CAMERA_TILT = 52
/** Vertical field of view. Narrow, for the flatter look of the original. */
export const BOARD_CAMERA_FOV = 32
/** Half the board's width including its frame, in squares. */
const BOARD_HALF = 4.7
/** Top of the tallest unit's head and weapon. */
const PIECE_TOP = 1.25
/** Share of the screen left free around the board. */
const MARGIN = 0.015

function pointsToFit() {
  const points = []
  for (const x of [-BOARD_HALF, BOARD_HALF]) {
    for (const z of [-BOARD_HALF, BOARD_HALF]) points.push([x, 0, z])
  }
  for (const x of [-3.9, 3.9]) points.push([x, PIECE_TOP, -3.5], [x, PIECE_TOP, 3.5])
  return points
}

const POINTS = pointsToFit()

/** Screen position (−1…1 on both axes) of a point for a camera looking down −Z. */
function project([x, y, z], distance, targetZ, halfHeight, aspect) {
  const tilt = (BOARD_CAMERA_TILT * Math.PI) / 180
  const dz = z - targetZ
  const up = y * Math.cos(tilt) - dz * Math.sin(tilt)
  const depth = distance - (y * Math.sin(tilt) + dz * Math.cos(tilt))
  return [x / (depth * halfHeight * aspect), up / (depth * halfHeight)]
}

/** targetZ that leaves equal space above and below the board at this distance. */
function centredTarget(distance, halfHeight, aspect) {
  let low = -4
  let high = 4
  for (let step = 0; step < 40; step += 1) {
    const middle = (low + high) / 2
    const ys = POINTS.map((point) => project(point, distance, middle, halfHeight, aspect)[1])
    // Looking further towards the player (larger z) moves the board up the screen.
    if (Math.max(...ys) + Math.min(...ys) > 0) high = middle
    else low = middle
  }
  return (low + high) / 2
}

/**
 * @param {{ aspect: number, orientation?: 'w' | 'b' }} view
 * @returns {{ position: number[], target: number[], fov: number }}
 */
export function getBoardCamera({ aspect, orientation = 'w' }) {
  const ratio = Number.isFinite(aspect) && aspect > 0 ? aspect : 16 / 9
  const halfHeight = Math.tan((BOARD_CAMERA_FOV * Math.PI) / 360)
  const fits = (distance) => {
    const targetZ = centredTarget(distance, halfHeight, ratio)
    return POINTS.every((point) =>
      project(point, distance, targetZ, halfHeight, ratio)
        .every((value) => Math.abs(value) <= 1 - MARGIN))
  }

  let near = 8
  let far = 120
  for (let step = 0; step < 40; step += 1) {
    const middle = (near + far) / 2
    if (fits(middle)) far = middle
    else near = middle
  }

  const targetZ = centredTarget(far, halfHeight, ratio)
  const tilt = (BOARD_CAMERA_TILT * Math.PI) / 180
  const side = orientation === 'b' ? -1 : 1
  return {
    position: [0, far * Math.sin(tilt), side * (targetZ + far * Math.cos(tilt))],
    target: [0, 0, side * targetZ],
    fov: BOARD_CAMERA_FOV,
  }
}
