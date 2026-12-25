import { Group, Matrix3, Matrix4, Quaternion, Vector3 } from 'three'

const UP = new Vector3(0, 1, 0)
/** Seconds in the air, squares it is thrown up, and the little bounce after. */
const AIR_TIME = 0.6
const THROW_HEIGHT = 0.42
const BOUNCE_TIME = 0.22
const BOUNCE_HEIGHT = 0.035
/** How deep it sinks at the end. */
const SINK_DEPTH = 0.35
const SAMPLES = 300

/** Longest and flattest direction of a cloud of points around the origin. */
export function mainAxes(points) {
  const spread = new Matrix3().set(0, 0, 0, 0, 0, 0, 0, 0, 0)
  const e = spread.elements
  for (const p of points) {
    const v = [p.x, p.y, p.z]
    for (let r = 0; r < 3; r += 1) for (let c = 0; c < 3; c += 1) e[c * 3 + r] += v[r] * v[c]
  }
  // Repeated multiplication turns any start towards the widest direction.
  const widest = (matrix, start) => {
    const axis = start.clone()
    for (let i = 0; i < 60; i += 1) if (axis.applyMatrix3(matrix).lengthSq() > 0) axis.normalize()
    return axis
  }
  const long = widest(spread, new Vector3(0.61, 0.53, 0.59))
  const across = new Vector3(0.31, -0.72, 0.62).cross(long).normalize()
  const other = long.clone().cross(across)
  // What is left is flat, so its angle has a closed form.
  const measure = (a, b) => a.dot(b.clone().applyMatrix3(spread))
  const angle = 0.5 * Math.atan2(2 * measure(across, other), measure(across, across) - measure(other, other))
  const wide = across.multiplyScalar(Math.cos(angle)).addScaledVector(other, Math.sin(angle))
  return { long, flat: long.clone().cross(wide).normalize() }
}

/** Points on what is still visible of `object`, in world space. */
function samplePoints(meshes) {
  const points = []
  for (const mesh of meshes) {
    const { geometry } = mesh
    const start = geometry.drawRange.start
    const total = geometry.index?.count ?? geometry.attributes.position.count
    const count = Math.min(geometry.drawRange.count, total - start)
    const step = Math.max(1, Math.floor(count / SAMPLES))
    for (let i = start; i < start + count; i += step) {
      const v = geometry.index ? geometry.index.getX(i) : i
      points.push(mesh.getVertexPosition(v, new Vector3()).applyMatrix4(mesh.matrixWorld))
    }
  }
  return points
}

/**
 * Throws a cut-off limb: it tumbles to `spot` and comes to lie flat on the board.
 *
 * @param limb a posed copy of the fighter that shows only the limb, not yet in the scene
 * @param world the fighter's own world matrix
 * @param heading direction the limb points when it lies there
 * @returns { group, place(seconds since the cut, sunk) }
 */
export function throwLimb({ limb, world, spot, heading, floor }) {
  limb.matrix.copy(world)
  limb.matrix.decompose(limb.position, limb.quaternion, limb.scale)
  limb.updateMatrixWorld(true)
  const meshes = []
  limb.traverseVisible((node) => { if (node.isMesh) meshes.push(node) })
  const points = samplePoints(meshes)
  const middle = points.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(points.length)
  for (const p of points) p.sub(middle)

  const { long, flat } = mainAxes(points)
  if (long.dot(heading) < 0) long.negate()
  if (flat.y < 0) flat.negate()
  const basis = (x, y) => new Matrix4().makeBasis(x, y, x.clone().cross(y))
  const lying = new Quaternion().setFromRotationMatrix(
    basis(heading, UP).multiply(basis(long, flat).transpose()),
  )
  const lowest = Math.min(...points.map((p) => p.clone().applyQuaternion(lying).y))
  const rest = new Vector3(spot.x, floor - lowest, spot.z)
  const tumble = new Vector3().subVectors(rest, middle).setY(0).normalize().cross(UP).negate()

  const group = new Group()
  group.position.copy(middle)
  group.add(limb)
  limb.position.sub(middle)

  const spin = new Quaternion()
  return {
    group,
    place(time, sunk) {
      const t = Math.min(1, Math.max(0, time / AIR_TIME))
      const after = Math.min(1, Math.max(0, (time - AIR_TIME) / BOUNCE_TIME))
      group.position.lerpVectors(middle, rest, t)
      group.position.y += 4 * THROW_HEIGHT * t * (1 - t) + 4 * BOUNCE_HEIGHT * after * (1 - after) - SINK_DEPTH * sunk
      group.quaternion.identity().slerp(lying, t)
      group.quaternion.premultiply(spin.setFromAxisAngle(tumble, -2 * Math.PI * (1 - t) * Math.sign(t)))
      group.visible = sunk < 1
    },
  }
}

/**
 * Throws everything a fighter holds out of its hands.
 *
 * @param landing per weapon: { at, heading }, in squares to the owner's left and ahead
 * @param yaw which way the owner faces
 */
export function throwWeapons({ held, landing, yaw, target, floor, stage }) {
  // At yaw 0 a unit looks along −Z, so its left is −X.
  const turned = ([left, ahead]) => new Vector3(-left, 0, -ahead).applyAxisAngle(UP, yaw)
  return held.map((prop, index) => {
    const { at, heading } = landing[index % landing.length]
    const flight = throwLimb({
      limb: prop.clone(true),
      world: prop.matrixWorld,
      spot: turned(at).add(new Vector3(target[0], 0, target[2])),
      heading: turned(heading).normalize(),
      floor,
    })
    prop.visible = false
    stage.add(flight.group)
    return flight
  })
}
