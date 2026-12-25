import {
  AdditiveBlending,
  Box3,
  CanvasTexture,
  Group,
  Line3,
  Matrix4,
  Quaternion,
  Sprite,
  SpriteMaterial,
  Vector3,
} from 'three'

import { smooth } from '../battle/planBattle.js'

/** Matches the crystals: the white queen's staff is pale blue, the black queen's red. */
export const COLORS = {
  w: { core: '#f2fbff', glow: '#3f9dff' },
  b: { core: '#fff0dc', glow: '#ff2f1a' },
}
const TRAIL = 9
const SPARKS = 18
/** Seconds the burst takes to fade. */
const BURST_TIME = 0.75

/**
 * How a staff is built, in its own coordinates: the middle of its crystal, and the point
 * on its shaft nearest to `hand` (also in the staff's coordinates).
 */
export function measureStaff(staff, hand) {
  staff.updateWorldMatrix(true, true)
  const toStaff = staff.matrixWorld.clone().invert()
  const points = []
  staff.traverse((node) => {
    if (!node.isMesh) return
    const toHere = toStaff.clone().multiply(node.matrixWorld)
    const { position } = node.geometry.attributes
    for (let index = 0; index < position.count; index += 1) {
      points.push(new Vector3().fromBufferAttribute(position, index).applyMatrix4(toHere))
    }
  })
  const farthest = (from) => points.reduce((a, b) => (b.distanceToSquared(from) > a.distanceToSquared(from) ? b : a))
  const one = farthest(points[0])
  const other = farthest(one)
  const length = one.distanceTo(other)
  // The crystal's end is the thicker one.
  const [crystal] = [one, other].map((end) => {
    const near = points.filter((point) => point.distanceTo(end) < 0.16 * length)
    const box = new Box3().setFromPoints(near)
    return { middle: box.getCenter(new Vector3()), girth: box.getSize(new Vector3()).length() }
  }).sort((a, b) => b.girth - a.girth)
  const shaft = new Line3(one, other)
  return { crystal: crystal.middle, grip: shaft.closestPointToPoint(hand, true, new Vector3()) }
}

/**
 * Turns the staff in the hand that holds it. The attack clips were made without a staff, so
 * left alone its crystal points backwards while she casts.
 *
 * @param rig { staff, crystal, grip, rest }: `rest` is the staff's own matrix in the hand
 * @param direction where the crystal should point from the hand (unit vector, world)
 * @param share 0 leaves the staff as the clip has it, 1 points it all the way
 */
export function aimStaff({ staff, crystal, grip, rest }, direction, share) {
  const hand = staff.parent
  hand.updateWorldMatrix(true, false)
  const world = hand.matrixWorld.clone().multiply(rest)
  const held = grip.clone().applyMatrix4(world)
  const pointing = crystal.clone().applyMatrix4(world).sub(held).normalize()
  const turn = new Quaternion().slerp(new Quaternion().setFromUnitVectors(pointing, direction), share)
  const about = new Matrix4().makeTranslation(held)
    .multiply(new Matrix4().makeRotationFromQuaternion(turn))
    .multiply(new Matrix4().makeTranslation(held.clone().negate()))
  hand.matrixWorld.clone().invert().multiply(about).multiply(world)
    .decompose(staff.position, staff.quaternion, staff.scale)
  staff.updateWorldMatrix(false, true)
}

/** Up while the light gathers, tipped at the victim when it is fired. */
export function staffDirection(ahead, thrust) {
  const tilt = 0.2 + 0.75 * thrust
  return new Vector3(ahead.x * Math.sin(tilt), Math.cos(tilt), ahead.z * Math.sin(tilt))
}

export function glowTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = 64
  canvas.height = 64
  const paint = canvas.getContext('2d')
  const fade = paint.createRadialGradient(32, 32, 0, 32, 32, 32)
  fade.addColorStop(0, 'rgba(255,255,255,1)')
  fade.addColorStop(0.35, 'rgba(255,255,255,0.55)')
  fade.addColorStop(1, 'rgba(255,255,255,0)')
  paint.fillStyle = fade
  paint.fillRect(0, 0, 64, 64)
  return new CanvasTexture(canvas)
}

/**
 * Light gathers at the crystal, flies to the victim and bursts.
 *
 * place(pose, crystal, chest): `pose` is { charge, flight, burst } from spellPose, the
 * other two are where the crystal and the victim's chest are now, in stage coordinates.
 */
export function buildSpell(color) {
  const { core, glow } = COLORS[color]
  const group = new Group()
  const texture = glowTexture()
  const made = []
  const halo = (tint, blending) => {
    const material = new SpriteMaterial({ map: texture, color: tint, transparent: true, depthWrite: false, ...(blending && { blending }) })
    const sprite = new Sprite(material)
    made.push(material)
    group.add(sprite)
    return sprite
  }
  const trail = Array.from({ length: TRAIL }, () => halo(glow))
  const heart = halo(core)
  heart.renderOrder = 2
  const flash = halo(core, AdditiveBlending)
  // In front of the victim, or his own body would hide the hit.
  flash.material.depthTest = false
  flash.renderOrder = 3
  const sparks = Array.from({ length: SPARKS }, (_, index) => {
    const sprite = halo(index % 3 ? glow : core)
    // Spread evenly over a ball.
    const up = 1 - (2 * (index + 0.5)) / SPARKS
    const round = index * 2.39996
    const flat = Math.sqrt(1 - up * up)
    return { sprite, way: new Vector3(flat * Math.cos(round), up * 0.8 + 0.25, flat * Math.sin(round)), reach: 0.28 + 0.1 * (index % 3) }
  })

  let from = null
  let to = null
  const show = (sprite, at, size, opacity) => {
    sprite.visible = opacity > 0 && size > 0
    sprite.position.copy(at)
    sprite.scale.setScalar(size)
    sprite.material.opacity = opacity
  }

  return {
    group,
    place({ charge, flight, burst }, crystal, chest) {
      // Where it is fired from, and where it hits, stay put once they have happened.
      if (flight <= 0) from = null
      else from ??= crystal.clone()
      if (burst <= 0) to = null
      else to ??= chest.clone()
      const flying = burst <= 0 && charge > 0
      const pulse = 1 + 0.12 * Math.sin(charge * 40)
      heart.visible = flying
      flash.visible = false
      trail.forEach((sprite) => { sprite.visible = false })
      sparks.forEach(({ sprite }) => { sprite.visible = false })

      if (flying) {
        const along = (share) => (from ? from.clone().lerp(chest, Math.max(0, share)) : crystal)
        const size = (0.012 + 0.036 * charge) * pulse
        show(heart, along(flight), size * 4.5, 1)
        trail.forEach((sprite, index) => {
          if (index > 0 && !from) return
          const share = 1 - index / TRAIL
          show(sprite, along(flight - index * 0.055), size * (from ? 8 : 12) * share, 0.85 * share)
        })
      }
      if (burst > 0 && burst < 1) {
        const spread = 1 - (1 - burst) ** 3
        show(flash, to, 0.35 + 0.75 * spread, Math.max(0, 1 - burst * 2.5))
        show(trail[0], to, 0.3 + 0.9 * spread, 0.8 * (1 - burst) ** 1.5)
        sparks.forEach(({ sprite, way, reach }) => {
          const at = to.clone().addScaledVector(way, reach * spread)
          at.y -= 0.18 * burst * burst
          show(sprite, at, 0.1 * (1 - 0.6 * burst), 1 - burst)
        })
      }
    },
    dispose() {
      texture.dispose()
      made.forEach((material) => material.dispose())
    },
  }
}

/**
 * Shares, 0 to 1, of the light gathered, the way flown and the burst faded; and of the
 * staff: `lift` turned crystal up, `thrust` tipped at the victim.
 */
export function spellPose(plan, elapsed) {
  const share = (start, end) => Math.min(1, Math.max(0, (elapsed - start) / (end - start)))
  const seconds = (time) => time / plan.speed
  const liftAt = Math.max(0, plan.chargeAt - seconds(0.5))
  return {
    lift: smooth(share(liftAt, liftAt + seconds(0.5))) * (1 - smooth(share(plan.settleAt, plan.settleAt + seconds(0.3)))),
    thrust: smooth(share(plan.castAt - seconds(0.2), plan.castAt))
      * (1 - smooth(share(plan.hitAt + seconds(0.3), plan.hitAt + seconds(0.9)))),
    charge: share(plan.chargeAt, plan.castAt),
    flight: share(plan.castAt, plan.hitAt),
    burst: share(plan.hitAt, plan.hitAt + BURST_TIME / plan.speed),
  }
}
