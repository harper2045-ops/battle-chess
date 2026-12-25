import {
  AdditiveBlending,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  RingGeometry,
  ShaderMaterial,
  Sprite,
  SpriteMaterial,
} from 'three'
import { glowTexture } from './spell.js'

const GOLD = '#ffb238'
const CORE = '#fff1c4'
const HEIGHT = 2.6
const RADIUS = 0.4
const SPARKS = 22

/** A column of golden light over a square, with a burst when the piece changes. */
export function buildCrownLight() {
  const group = new Group()
  const texture = glowTexture()
  const made = [texture]
  const keep = (thing) => { made.push(thing); return thing }

  const beam = new Mesh(
    keep(new CylinderGeometry(RADIUS * 0.8, RADIUS, HEIGHT, 40, 1, true)),
    keep(new ShaderMaterial({
      uniforms: { strength: { value: 0 }, tint: { value: new Color(GOLD) } },
      vertexShader: `varying float up; varying float facing;
        void main() {
          up = uv.y;
          vec4 at = modelViewMatrix * vec4(position, 1.0);
          facing = abs(dot(normalize(normalMatrix * normal), normalize(at.xyz)));
          gl_Position = projectionMatrix * at;
        }`,
      fragmentShader: `uniform float strength; uniform vec3 tint; varying float up; varying float facing;
        // Fades out at its sides, so it looks like light and not like a glass.
        void main() { gl_FragColor = vec4(tint, strength * pow(1.0 - up, 1.4) * 0.42 * smoothstep(0.0, 0.7, facing)); }`,
      transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending,
    })),
  )
  beam.position.y = HEIGHT / 2
  group.add(beam)

  const ring = new Mesh(
    keep(new RingGeometry(0.86, 1, 48)),
    keep(new MeshBasicMaterial({ color: GOLD, transparent: true, depthWrite: false, side: DoubleSide })),
  )
  ring.rotation.x = -Math.PI / 2
  ring.position.y = 0.012
  group.add(ring)

  const glow = (color, extra) => {
    const sprite = new Sprite(keep(new SpriteMaterial({ map: texture, color, transparent: true, depthWrite: false, ...extra })))
    group.add(sprite)
    return sprite
  }
  const flash = glow(CORE, { depthTest: false, blending: AdditiveBlending })
  flash.position.y = 0.5
  flash.renderOrder = 3
  const sparks = Array.from({ length: SPARKS }, (_, index) => ({
    sprite: glow(index % 3 ? GOLD : CORE),
    round: index * 2.39996,
    away: 0.14 + 0.3 * (((index * 7) % SPARKS) / SPARKS),
    start: index / SPARKS,
  }))

  const show = (thing, opacity) => {
    thing.visible = opacity > 0.002
    thing.material.opacity = opacity
  }
  return {
    group,
    /** @param light from crowningPose; @param seconds a clock for the drifting sparks */
    place({ beam: bright, burst }, seconds) {
      beam.visible = bright > 0
      beam.material.uniforms.strength.value = bright
      const bursting = burst > 0 && burst < 1
      const spread = 1 - (1 - burst) ** 3
      ring.scale.setScalar(bursting ? RADIUS + 0.5 * spread : RADIUS)
      show(ring, bursting ? 1 - burst : 0.8 * bright)
      show(flash, bursting ? Math.max(0, 1 - burst * 2) : 0.35 * bright * bright)
      flash.scale.setScalar(bursting ? 1 + 1.1 * spread : 0.9)
      for (const { sprite, round, away, start } of sparks) {
        // Drift upwards round the pawn, then fly out with the burst.
        const up = (start + seconds * 0.55) % 1
        const out = away + (bursting ? 0.4 * spread : 0)
        const angle = round + seconds * 0.8
        sprite.position.set(Math.cos(angle) * out, 0.05 + up * 1.3, Math.sin(angle) * out)
        sprite.scale.setScalar(0.075)
        show(sprite, bright * Math.sin(Math.PI * up))
      }
    },
    dispose() { made.forEach((thing) => thing.dispose()) },
  }
}

/** Gives `actor` its own materials, which can be made to shine golden. */
export function gild(actor) {
  const made = new Map()
  const own = (source) => {
    if (!made.has(source)) {
      const material = source.clone()
      made.set(source, { material, rest: material.emissive?.clone() })
    }
    return made.get(source).material
  }
  actor.traverse((node) => {
    if (!node.isMesh) return
    node.material = Array.isArray(node.material) ? node.material.map(own) : own(node.material)
  })
  const gold = new Color(GOLD)
  return {
    shine(amount) {
      for (const { material, rest } of made.values()) if (rest) material.emissive.copy(rest).lerp(gold, 0.5 * amount)
    },
    dispose() { for (const { material } of made.values()) material.dispose() },
  }
}
