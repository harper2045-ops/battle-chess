import {
  BufferAttribute,
  BufferGeometry,
  Float32BufferAttribute,
  Matrix4,
  MeshStandardMaterial,
  DoubleSide,
  SkinnedMesh,
  Uint16BufferAttribute,
  Vector3,
} from 'three'

/**
 * Takes a unit's arms and legs off without touching its model file: the triangles are
 * sorted into body and limbs, and the open ends are closed with a cap.
 */

/** In the order they come off, as in the film. */
export const LIMBS = ['leftArm', 'rightArm', 'rightLeg', 'leftLeg']

/** Where the cut goes: share of the way down the upper arm or thigh. */
const CUT_AT = { arm: 0.5, leg: 0.42 }
const cutShare = (limb) => CUT_AT[limb.endsWith('Arm') ? 'arm' : 'leg']
/** Skirt further from the middle of the thigh than this share of its length stays on him. */
const SKIRT = 0.42

/** Where each bone sits in the mesh's own space, before any motion. */
function bindPositions(mesh) {
  const toMesh = mesh.bindMatrix.clone().invert()
  return mesh.skeleton.boneInverses.map((inverse) =>
    new Vector3().setFromMatrixPosition(new Matrix4().copy(inverse).invert().premultiply(toMesh)))
}

/** { limb: { top, next } }: skeleton indices of the upper arm or thigh and the bone after it. */
export function findLimbs(bones, positions, handIndices) {
  const limbs = {}
  const side = (index) => (positions[index].x > positions[0].x ? 'left' : 'right')
  for (const hand of handIndices) {
    const next = bones.indexOf(bones[hand].parent)
    const top = bones.indexOf(bones[next].parent)
    limbs[`${side(top)}Arm`] = { top, next }
  }
  bones.forEach((bone, top) => {
    if (bone.parent !== bones[0] || positions[top].y >= positions[0].y) return
    limbs[`${side(top)}Leg`] = { top, next: bones.indexOf(bone.children.find((child) => child.isBone)) }
  })
  for (const limb of LIMBS) if (!limbs[limb]) throw new Error(`No ${limb} on this skeleton`)
  return limbs
}

/**
 * Sorts triangles so that dropping the end of the list drops the limbs in order:
 * body, then the last limb to go, ... then the first.
 *
 * @returns { index, body: [start, count] per number of limbs lost, limbs: { limb: [start, count] },
 *            edges: { limb: [a, b, a, b, ...] vertex pairs along the cut } }
 */
export function sortTriangles(geometry, bones, positions, limbs) {
  const { position, skinIndex, skinWeight } = geometry.attributes
  const total = geometry.index ? geometry.index.count : position.count
  const corner = geometry.index ? (i) => geometry.index.getX(i) : (i) => i

  const limbOfBone = bones.map((bone) => {
    for (let node = bone; node; node = node.parent) {
      const found = LIMBS.findIndex((limb) => bones[limbs[limb].top] === node)
      if (found >= 0) return found
    }
    return -1
  })
  const cuts = LIMBS.map((limb) => {
    const top = positions[limbs[limb].top]
    const axis = positions[limbs[limb].next].clone().sub(top)
    return { from: top, axis, limit: cutShare(limb) * axis.lengthSq(), leg: limb.endsWith('Leg') }
  })

  const weight = new Float64Array(LIMBS.length)
  const at = new Vector3()
  const vertex = new Vector3()
  const owners = new Int8Array(total / 3).fill(-1)
  for (let triangle = 0; triangle < owners.length; triangle += 1) {
    weight.fill(0)
    at.set(0, 0, 0)
    for (let k = 0; k < 3; k += 1) {
      const v = corner(triangle * 3 + k)
      at.add(vertex.fromBufferAttribute(position, v))
      for (let c = 0; c < 4; c += 1) {
        const limb = limbOfBone[skinIndex.getComponent(v, c)]
        if (limb >= 0) weight[limb] += skinWeight.getComponent(v, c)
      }
    }
    at.divideScalar(3)
    const limb = weight.indexOf(Math.max(...weight))
    if (weight[limb] < 1.5) continue
    const { from, axis, limit, leg } = cuts[limb]
    const down = at.sub(from).dot(axis)
    if (down <= limit) continue
    const aside = at.addScaledVector(axis, -down / axis.lengthSq()).length() / axis.length()
    if (leg && down < axis.lengthSq() && aside > SKIRT) continue
    owners[triangle] = limb
  }

  // Edges with the limb on one side and the body on the other, matched by place because
  // the models repeat their vertices.
  const keyOf = (v) => `${Math.round(position.getX(v) * 1e4)},${Math.round(position.getY(v) * 1e4)},${Math.round(position.getZ(v) * 1e4)}`
  const near = (triangle) => cuts.some(({ from, axis, limit }) => {
    vertex.fromBufferAttribute(position, corner(triangle * 3)).sub(from)
    return Math.abs(vertex.dot(axis) - limit) < 0.35 * axis.lengthSq()
  })
  const bodyEdges = new Set()
  const limbEdges = []
  for (let triangle = 0; triangle < owners.length; triangle += 1) {
    if (!near(triangle)) continue
    for (let k = 0; k < 3; k += 1) {
      const a = corner(triangle * 3 + k)
      const b = corner(triangle * 3 + ((k + 1) % 3))
      const ends = [keyOf(a), keyOf(b)]
      const key = ends[0] < ends[1] ? ends.join('|') : `${ends[1]}|${ends[0]}`
      if (owners[triangle] < 0) bodyEdges.add(key)
      else limbEdges.push({ key, limb: owners[triangle], a, b })
    }
  }
  const edges = Object.fromEntries(LIMBS.map((limb) => [limb, []]))
  for (const { key, limb, a, b } of limbEdges) if (bodyEdges.has(key)) edges[LIMBS[limb]].push(a, b)

  const index = new Uint32Array(total)
  let filled = 0
  const take = (owner) => {
    const start = filled
    for (let triangle = 0; triangle < owners.length; triangle += 1) {
      if (owners[triangle] !== owner) continue
      for (let k = 0; k < 3; k += 1) index[filled++] = corner(triangle * 3 + k)
    }
    return [start, filled - start]
  }
  take(-1)
  const ranges = {}
  for (let limb = LIMBS.length - 1; limb >= 0; limb -= 1) ranges[LIMBS[limb]] = take(limb)
  const body = [[0, total], ...LIMBS.map((limb) => [0, ranges[limb][0]])]
  return { index, body, limbs: ranges, edges }
}

const SPOKES = 24

/**
 * Closes a cut with a flat disc across it. The rim itself is ragged, and layered armour
 * gives it several rings, so the disc takes the rim's rough outline: per direction the
 * widest point, but no plate that sticks out far.
 */
function capGeometry(geometry, rim, bone, from, axis) {
  const { position } = geometry.attributes
  const vertex = new Vector3()
  const points = rim.map((v) => vertex.fromBufferAttribute(position, v).clone())
  const middle = points.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(Math.max(1, points.length))
  middle.addScaledVector(axis, from.clone().sub(middle).dot(axis))
  const right = new Vector3(0, 0, 1).cross(axis).normalize()
  const up = axis.clone().cross(right)
  const flat = points.map((p) => {
    p.sub(middle)
    return [p.dot(right), p.dot(up)]
  })
  const reach = flat.map(([x, y]) => Math.hypot(x, y)).sort((a, b) => a - b)
  const usual = reach[Math.floor(reach.length / 2)] ?? 0
  const outline = Array.from({ length: SPOKES }, (_, spoke) => {
    const angle = (spoke / SPOKES) * 2 * Math.PI
    const widest = Math.max(...flat.map(([x, y]) => {
      const off = Math.atan2(y, x) - angle
      return Math.cos(off) > 0.9 ? Math.hypot(x, y) : 0
    }))
    return Math.min(1.15 * usual, Math.max(0.7 * usual, widest))
  })
  const at = (spoke) => {
    const angle = (spoke / SPOKES) * 2 * Math.PI
    const size = outline[spoke % SPOKES]
    return middle.clone().addScaledVector(right, Math.cos(angle) * size).addScaledVector(up, Math.sin(angle) * size)
  }
  const places = []
  for (let spoke = 0; spoke < SPOKES; spoke += 1) {
    for (const corner of [middle, at(spoke), at(spoke + 1)]) places.push(...corner.toArray())
  }
  const count = SPOKES * 3
  const each = (values) => Array.from({ length: count }, () => values).flat()
  const cap = new BufferGeometry()
  cap.setAttribute('position', new Float32BufferAttribute(places, 3))
  cap.setAttribute('normal', new Float32BufferAttribute(each(axis.toArray()), 3))
  cap.setAttribute('skinIndex', new Uint16BufferAttribute(each([bone, 0, 0, 0]), 4))
  cap.setAttribute('skinWeight', new Float32BufferAttribute(each([1, 0, 0, 0]), 4))
  return cap
}

const capMaterial = new MeshStandardMaterial({ color: '#5c1a14', roughness: 0.75, side: DoubleSide })

/** Same vertices, other triangles. */
function withRange(source, index, [start, count]) {
  const geometry = new BufferGeometry()
  for (const [name, attribute] of Object.entries(source.attributes)) geometry.setAttribute(name, attribute)
  geometry.setIndex(index)
  geometry.setDrawRange(start, count)
  geometry.boundingBox = source.boundingBox
  geometry.boundingSphere = source.boundingSphere
  return geometry
}

/** Kept for the life of the page, one per model, so a second duel starts at once. */
const cache = new WeakMap()

/**
 * @param mesh the unit's skinned mesh
 * @param hands bones that hold the sword and the shield
 * @returns { ranges (body triangles left after each loss), pieces: { limb: geometry },
 *            caps: { limb: geometry }, bodyFor() (a fresh body geometry) }
 */
export function splitLimbs(mesh, hands) {
  const source = mesh.geometry
  if (cache.has(source)) return cache.get(source)
  const { bones } = mesh.skeleton
  const positions = bindPositions(mesh)
  const limbs = findLimbs(bones, positions, hands.map((hand) => bones.indexOf(hand)))
  const sorted = sortTriangles(source, bones, positions, limbs)
  const index = new BufferAttribute(sorted.index, 1)
  const split = {
    ranges: sorted.body,
    pieces: Object.fromEntries(LIMBS.map((limb) => [limb, withRange(source, index, sorted.limbs[limb])])),
    caps: Object.fromEntries(LIMBS.map((limb) => {
      const { top, next } = limbs[limb]
      const axis = positions[next].clone().sub(positions[top])
      const from = positions[top].clone().addScaledVector(axis, cutShare(limb))
      return [limb, capGeometry(source, sorted.edges[limb], top, from, axis.normalize())]
    })),
    bodyFor: () => withRange(source, index, sorted.body[0]),
  }
  cache.set(source, split)
  return split
}

/** A cap that moves with `mesh`. */
export function capFor(mesh, geometry) {
  const cap = new SkinnedMesh(geometry, capMaterial)
  cap.bind(mesh.skeleton, mesh.bindMatrix)
  cap.position.copy(mesh.position)
  cap.quaternion.copy(mesh.quaternion)
  cap.scale.copy(mesh.scale)
  cap.frustumCulled = false
  cap.castShadow = false
  return cap
}
