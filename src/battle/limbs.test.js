import { describe, expect, it } from 'vitest'
import { Bone, BufferGeometry, Float32BufferAttribute, Skeleton, SkinnedMesh, Uint16BufferAttribute } from 'three'
import { LIMBS, splitLimbs } from './limbs.js'

/** A stick man: hips, four limbs of three bones, one square tube of triangles per limb. */
function stickMan() {
  const hips = new Bone()
  hips.position.set(0, 1, 0)
  const bones = [hips]
  const limb = (x, y) => [0, 1, 2].map((step) => {
    const bone = new Bone()
    bone.position.set(step ? 0 : x, step ? -0.4 : y, 0)
    bones[step ? bones.length - 1 : 0].add(bone)
    bones.push(bone)
    return bones.length - 1
  })
  const chains = [limb(0.3, 0.5), limb(-0.3, 0.5), limb(0.1, -0.1), limb(-0.1, -0.1)]
  const places = []
  const joints = []
  const weights = []
  const vertex = (x, y, z, bone) => {
    places.push(x, y, z)
    joints.push(bone, 0, 0, 0)
    weights.push(1, 0, 0, 0)
  }
  chains.forEach((chain, index) => {
    const [x, top] = [[0.3, 1.5], [-0.3, 1.5], [0.1, 0.9], [-0.1, 0.9]][index]
    const ring = [[-0.05, -0.05], [0.05, -0.05], [0.05, 0.05], [-0.05, 0.05]]
    for (let row = 0; row < 16; row += 1) {
      const [y, below] = [top - row * 0.05, top - (row + 1) * 0.05]
      const bone = chain[Math.min(2, Math.floor((row * 0.05 + 1e-9) / 0.4))]
      ring.forEach(([dx, dz], k) => {
        const [ex, ez] = ring[(k + 1) % 4]
        for (const [a, b, c] of [[dx, y, dz], [ex, y, ez], [ex, below, ez], [dx, y, dz], [ex, below, ez], [dx, below, dz]]) {
          vertex(x + a, b, c, bone)
        }
      })
    }
  })
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(places, 3))
  geometry.setAttribute('skinIndex', new Uint16BufferAttribute(joints, 4))
  geometry.setAttribute('skinWeight', new Float32BufferAttribute(weights, 4))
  const mesh = new SkinnedMesh(geometry)
  mesh.add(hips)
  mesh.updateMatrixWorld(true)
  mesh.bind(new Skeleton(bones))
  return { mesh, hands: [bones[chains[1][2]], bones[chains[0][2]]] }
}

describe('splitLimbs', () => {
  const { mesh, hands } = stickMan()
  const split = splitLimbs(mesh, hands)
  const { position } = mesh.geometry.attributes

  it('gives every triangle to the body or to one limb', () => {
    const limbs = LIMBS.reduce((sum, limb) => sum + split.pieces[limb].drawRange.count, 0)
    expect(split.ranges[4][1] + limbs).toBe(position.count)
    expect(split.ranges[0][1]).toBe(position.count)
    split.ranges.slice(1).forEach(([, count], index) => expect(count).toBeLessThan(split.ranges[index][1]))
  })

  it('takes each limb from its own side, below the cut', () => {
    for (const limb of LIMBS) {
      const { index, drawRange } = split.pieces[limb]
      expect(drawRange.count).toBeGreaterThan(0)
      for (let i = drawRange.start; i < drawRange.start + drawRange.count; i += 1) {
        const v = index.getX(i)
        expect(Math.sign(position.getX(v))).toBe(limb.startsWith('left') ? 1 : -1)
        expect(position.getY(v)).toBeLessThan(limb.endsWith('Arm') ? 1.36 : 0.8)
      }
    }
  })

  it('closes every cut, and does the work once per model', () => {
    for (const limb of LIMBS) {
      split.caps[limb].computeBoundingBox()
      expect(split.caps[limb].boundingBox.max.x - split.caps[limb].boundingBox.min.x).toBeGreaterThan(0.05)
    }
    expect(splitLimbs(mesh, hands)).toBe(split)
  })
})
