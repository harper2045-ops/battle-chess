import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Vector3 } from 'three'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { shatter } from './stone.js'

const FLOOR = 0.04

beforeAll(() => {
  // The dust is drawn on a canvas, which tests don't have.
  const paint = { createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => paint }) })
})

function statue() {
  const actor = new Group()
  const body = new Mesh(new BoxGeometry(0.3, 1, 0.3, 4, 12, 4), new MeshStandardMaterial())
  body.position.set(2.5, FLOOR + 0.5, -1.5)
  actor.add(body)
  return { actor, triangles: body.geometry.index.count / 3 }
}

const lumpsOf = (group) => group.children.filter((child) => child.isGroup && child.children[0]?.isMesh)
const triangles = (group) => lumpsOf(group)
  .flatMap(({ children }) => children)
  .reduce((sum, { geometry }) => sum + geometry.index.count / 3, 0)

/** The corners a lump really uses, where they are now. */
function cornersOf(lump) {
  lump.updateMatrixWorld(true)
  return lump.children.flatMap((mesh) => Array.from(mesh.geometry.index.array, (vertex) =>
    mesh.getVertexPosition(vertex, new Vector3()).applyMatrix4(mesh.matrixWorld)))
}

describe('the statue falls to bits', () => {
  const { actor, triangles: total } = statue()
  const rubble = () => shatter({ actor, target: [2.5, 0, -1.5], floor: FLOOR })

  it('loses nothing, and starts in one piece', () => {
    const { group, place } = rubble()
    place(0, 0)
    expect(triangles(group)).toBe(total)
    const heights = lumpsOf(group).flatMap(cornersOf).map(({ y }) => y)
    expect(Math.min(...heights)).toBeCloseTo(FLOOR)
    expect(Math.max(...heights)).toBeCloseTo(FLOOR + 1)
  })

  it('ends as a low heap on its own square', () => {
    const { group, place } = rubble()
    place(3, 0)
    for (const lump of lumpsOf(group)) {
      const corners = cornersOf(lump)
      expect(Math.min(...corners.map(({ y }) => y))).toBeGreaterThan(FLOOR - 0.03)
      expect(Math.abs(lump.position.x - 2.5)).toBeLessThan(0.45)
      expect(Math.abs(lump.position.z + 1.5)).toBeLessThan(0.45)
      expect(Math.max(...corners.map(({ y }) => y))).toBeLessThan(FLOOR + 0.6)
    }
    place(4, 1)
    expect(group.visible).toBe(false)
  })
})
