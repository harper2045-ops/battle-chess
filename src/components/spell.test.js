import { BoxGeometry, Group, Mesh, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { aimStaff, measureStaff, spellPose, staffDirection } from './spell.js'

describe('queen’s spell', () => {
  it('gathers, flies and bursts in turn, then is over', () => {
    const plan = { chargeAt: 1, castAt: 2, hitAt: 2.2, settleAt: 4, speed: 1 }
    expect(spellPose(plan, 0.5)).toEqual({ lift: 0, thrust: 0, charge: 0, flight: 0, burst: 0 })
    expect(spellPose(plan, 1.5)).toMatchObject({ charge: 0.5, flight: 0 })
    const flying = spellPose(plan, 2.1)
    expect(flying.flight).toBeCloseTo(0.5)
    expect(flying.burst).toBe(0)
    expect(spellPose(plan, 2.3).burst).toBeGreaterThan(0)
    expect(spellPose(plan, 5)).toEqual({ lift: 0, thrust: 0, charge: 1, flight: 1, burst: 1 })
  })

  it('turns the crystal up in the hand, whichever way the staff was modelled', () => {
    for (const flip of [0, Math.PI]) {
      const hand = new Group()
      hand.position.set(1, 1, 0)
      hand.rotation.z = 2
      const staff = new Group()
      const orb = new Mesh(new BoxGeometry(0.3, 0.3, 0.3))
      orb.position.y = 1
      staff.add(new Mesh(new BoxGeometry(0.05, 2, 0.05)), orb)
      staff.rotation.x = flip
      hand.add(staff)
      staff.updateMatrix()
      const rig = { staff, rest: staff.matrix.clone(), ...measureStaff(staff, new Vector3(0.1, 0, 0)) }
      expect(rig.crystal.y).toBeGreaterThan(0.8)

      aimStaff(rig, staffDirection(new Vector3(0, 0, -1), 0), 1)
      expect(staff.localToWorld(rig.crystal.clone()).y).toBeGreaterThan(1.7)
      expect(staff.localToWorld(rig.grip.clone()).distanceTo(hand.position)).toBeLessThan(0.11)

      aimStaff(rig, staffDirection(new Vector3(0, 0, -1), 1), 1)
      expect(staff.localToWorld(rig.crystal.clone()).z).toBeLessThan(-0.6)
    }
  })
})
