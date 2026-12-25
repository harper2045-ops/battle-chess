import { describe, expect, it } from 'vitest'
import { BoxGeometry, Group, Matrix4, Mesh, Vector3, Box3 } from 'three'
import { mainAxes, throwLimb } from './flyingLimb.js'

describe('mainAxes', () => {
  it('finds the long and the flat direction', () => {
    const points = []
    for (const x of [-1, 1]) for (const y of [-5, 5]) for (const z of [-2, 2]) points.push(new Vector3(x, y, z))
    const { long, flat } = mainAxes(points)
    expect(Math.abs(long.y)).toBeCloseTo(1)
    expect(Math.abs(flat.x)).toBeCloseTo(1)
  })
})

describe('throwLimb', () => {
  it('starts where the limb was and ends lying flat on the board', () => {
    const limb = new Group()
    limb.add(new Mesh(new BoxGeometry(0.1, 0.5, 0.2)))
    limb.children[0].getVertexPosition = function vertex(index, target) {
      return target.fromBufferAttribute(this.geometry.attributes.position, index)
    }
    const flight = throwLimb({
      limb,
      world: new Matrix4().makeTranslation(1, 0.8, 1),
      spot: new Vector3(1.3, 0, 1),
      heading: new Vector3(0, 0, 1),
      floor: 0.04,
    })
    flight.place(0, 0)
    const start = new Box3().setFromObject(flight.group).getCenter(new Vector3())
    expect(start.distanceTo(new Vector3(1, 0.8, 1))).toBeLessThan(0.02)
    flight.place(2, 0)
    const lying = new Box3().setFromObject(flight.group)
    expect(lying.min.y).toBeCloseTo(0.04)
    expect(lying.max.y - lying.min.y).toBeCloseTo(0.1)
    expect(lying.max.z - lying.min.z).toBeCloseTo(0.5)
    flight.place(3, 1)
    expect(flight.group.visible).toBe(false)
  })
})
