import {
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  TorusGeometry,
} from 'three'

/** A frog with a queen's crown, built from simple shapes. About 0.4 squares tall; looks along −Z. */
export function buildFrog() {
  const group = new Group()
  const made = []
  const keep = (thing) => { made.push(thing); return thing }
  const paint = (color, extra) => keep(new MeshStandardMaterial({ color, roughness: 0.35, ...extra }))
  const skin = paint('#3d7a24')
  const belly = paint('#b5c47c')
  const gold = paint('#e8b531', { metalness: 0.6, emissive: '#4a3000' })
  const eye = paint('#f4e27a', { emissive: '#4a4010' })
  const black = paint('#0c0c0c', { roughness: 0.1 })
  const ball = keep(new SphereGeometry(1, 24, 18))
  const add = (geometry, material, [x, y, z], [sx, sy, sz], parent = group) => {
    const mesh = new Mesh(geometry, material)
    mesh.position.set(x, y, z)
    mesh.scale.set(sx, sy, sz)
    parent.add(mesh)
    return mesh
  }

  add(ball, skin, [0, 0.13, 0.04], [0.15, 0.115, 0.18])
  add(ball, belly, [0, 0.11, -0.02], [0.125, 0.095, 0.15])
  const head = new Group()
  head.position.set(0, 0.2, -0.1)
  group.add(head)
  add(ball, skin, [0, 0.012, 0], [0.125, 0.07, 0.105], head)
  add(ball, belly, [0, -0.018, -0.008], [0.115, 0.055, 0.1], head)
  const throat = add(ball, belly, [0, -0.05, -0.05], [0.06, 0.04, 0.05], head)
  for (const side of [-1, 1]) {
    add(ball, skin, [side * 0.07, 0.07, -0.02], [0.045, 0.045, 0.045], head)
    add(ball, eye, [side * 0.074, 0.076, -0.04], [0.034, 0.034, 0.034], head)
    add(ball, black, [side * 0.076, 0.078, -0.066], [0.013, 0.02, 0.012], head)
    // Folded hind legs, and front legs planted under the chest.
    add(ball, skin, [side * 0.15, 0.085, 0.11], [0.055, 0.075, 0.115]).rotation.y = side * 0.35
    add(ball, skin, [side * 0.19, 0.018, 0.04], [0.045, 0.018, 0.095]).rotation.y = -side * 0.5
    add(ball, skin, [side * 0.11, 0.07, -0.09], [0.028, 0.075, 0.03]).rotation.z = side * 0.35
    add(ball, skin, [side * 0.135, 0.014, -0.125], [0.04, 0.014, 0.05])
  }

  const crown = new Group()
  crown.position.set(0, 0.09, 0.01)
  crown.rotation.z = -0.14
  head.add(crown)
  add(keep(new TorusGeometry(0.055, 0.011, 8, 24)), gold, [0, 0, 0], [1, 1, 1], crown).rotation.x = Math.PI / 2
  const spike = keep(new CylinderGeometry(0.002, 0.016, 0.06, 8))
  for (let point = 0; point < 6; point += 1) {
    const angle = (point / 6) * 2 * Math.PI
    add(spike, gold, [Math.cos(angle) * 0.055, 0.032, Math.sin(angle) * 0.055], [1, 1, 1], crown)
  }

  return {
    group,
    /** @param croak 0 to 1; @param seconds a clock for its breathing */
    place(croak, seconds) {
      const breath = Math.sin(seconds * 7)
      throat.scale.set(0.06 + 0.045 * croak, 0.04 + 0.045 * croak + 0.003 * breath, 0.05 + 0.045 * croak)
      head.rotation.x = 0.16 * croak
      head.rotation.y = 0.3 * Math.sin(seconds * 1.7)
    },
    dispose() { made.forEach((thing) => thing.dispose()) },
  }
}
