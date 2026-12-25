import {
  CylinderGeometry,
  Group,
  LatheGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  SphereGeometry,
  Vector2,
  Vector3,
} from 'three'

/** The king's little brass blunderbuss, in squares, pointing along +Z from the grip. */
export const MUZZLE = new Vector3(0, 0.03, 0.27)

const brass = new MeshStandardMaterial({ color: '#d2a04a', metalness: 0.75, roughness: 0.32 })
const wood = new MeshStandardMaterial({ color: '#5a3018', roughness: 0.6 })
const iron = new MeshStandardMaterial({ color: '#2c2b2e', metalness: 0.7, roughness: 0.45 })

export function buildPistol() {
  const pistol = new Group()
  const add = (geometry, material, position, tilt = 0) => {
    const mesh = new Mesh(geometry, material)
    mesh.position.set(...position)
    mesh.rotation.x = tilt
    mesh.castShadow = true
    pistol.add(mesh)
  }
  // Barrel with a trumpet mouth; lathes stand along Y, so lay them along Z.
  const profile = [[0, 0], [0.024, 0], [0.02, 0.05], [0.018, 0.2], [0.028, 0.235], [0.042, 0.255], [0.032, 0.255], [0.014, 0.2], [0, 0.19]]
  add(new LatheGeometry(profile.map(([x, y]) => new Vector2(x, y)), 16), brass, [0, 0.03, 0.02], Math.PI / 2)
  add(new CylinderGeometry(0.018, 0.022, 0.15, 10), wood, [0, 0.008, 0.07], Math.PI / 2)
  add(new CylinderGeometry(0.02, 0.026, 0.12, 10), wood, [0, -0.03, -0.015], 0.5)
  add(new SphereGeometry(0.028, 12, 10), brass, [0, -0.085, -0.045])
  add(new CylinderGeometry(0.005, 0.008, 0.05, 6), iron, [0, 0.07, 0.02], -0.6)
  return pistol
}

const FLASH_TIME = 0.1
const PUFFS = 9

/**
 * Muzzle flash and a drifting cloud. `place(seconds since the shot)` is all it needs.
 *
 * @param size 1 for the shot, less for the wisp blown off afterwards
 */
export function buildSmoke({ from, direction, size = 1, flash = true, life = 1.3 }) {
  const group = new Group()
  const ball = new SphereGeometry(1, 12, 10)
  const puffs = Array.from({ length: PUFFS }, (_, index) => {
    const material = new MeshBasicMaterial({ color: '#d8d4cc', transparent: true, depthWrite: false })
    const mesh = new Mesh(ball, material)
    const angle = index * 2.4
    const drift = direction.clone().multiplyScalar(0.07 + 0.05 * (index % 4))
      .add(new Vector3(Math.cos(angle) * 0.05, 0.05 + 0.02 * (index % 3), Math.sin(angle) * 0.05))
    group.add(mesh)
    return { mesh, material, drift, grown: 0.045 + 0.014 * (index % 3) }
  })
  const flame = new Mesh(ball, new MeshBasicMaterial({ color: '#ffd166' }))
  group.add(flame)
  return {
    group,
    place(time) {
      const age = time / life
      group.visible = age >= 0 && age < 1
      if (!group.visible) return
      const spread = 1 - (1 - age) ** 3
      for (const { mesh, material, drift, grown } of puffs) {
        mesh.position.copy(from).addScaledVector(drift, 1.6 * spread * size)
        mesh.scale.setScalar((0.015 + grown * 1.5 * spread) * size)
        material.opacity = 0.6 * (1 - age)
      }
      flame.visible = flash && time < FLASH_TIME
      flame.position.copy(from).addScaledVector(direction, 0.05)
      flame.scale.setScalar(0.075 * (1 - 0.5 * (time / FLASH_TIME)))
    },
    dispose() {
      ball.dispose()
      flame.material.dispose()
      puffs.forEach(({ material }) => material.dispose())
    },
  }
}
