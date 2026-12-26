import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Group,
  Mesh,
  Quaternion,
  Sprite,
  SpriteMaterial,
  Vector3,
} from 'three'
import { glowTexture } from './spell.js'

/** Above any head: everything is stone. */
const ALL = 100
/** The creeping edge glows in the colour of her spell. */
const EDGE = { w: '0.25, 0.65, 1.3', b: '1.3, 0.3, 0.12' }

/**
 * Gives `actor` its own materials, which turn to stone from the feet up.
 *
 * @returns { level(height), dispose() }: everything below `height` (world) is stone
 */
export function stoneSkin(actor, color) {
  const limit = { value: -ALL }
  const made = new Map()
  const harden = (source) => {
    if (made.has(source)) return made.get(source)
    const material = source.clone()
    material.side = DoubleSide
    material.onBeforeCompile = (shader) => {
      shader.uniforms.stoneLimit = limit
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying float vStoneY;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvStoneY = (modelMatrix * vec4(transformed, 1.0)).y;')
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vStoneY;\nuniform float stoneLimit;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          float stone = 1.0 - smoothstep(stoneLimit - 0.02, stoneLimit + 0.02, vStoneY);
          float shade = sqrt(dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1)));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.40, 0.385, 0.36) * (0.45 + 0.9 * shade), stone);
          roughnessFactor = mix(roughnessFactor, 0.95, stone);
          metalnessFactor = mix(metalnessFactor, 0.0, stone);
          totalEmissiveRadiance = mix(totalEmissiveRadiance, vec3(0.0), stone)
            + vec3(${EDGE[color]}) * (1.0 - smoothstep(0.0, 0.05, abs(vStoneY - stoneLimit)));`)
    }
    material.customProgramCacheKey = () => `stone-${color}`
    made.set(source, material)
    return material
  }
  actor.traverse((node) => {
    if (!node.isMesh) return
    node.material = Array.isArray(node.material) ? node.material.map(harden) : harden(node.material)
  })
  return {
    level(height) { limit.value = height },
    dispose() { made.forEach((material) => material.dispose()) },
  }
}

/** Spread `count` seeds over the points, each as far as possible from the ones before. */
function spreadSeeds(points, count) {
  const seeds = [points[0]]
  const nearest = points.map((point) => point.distanceToSquared(seeds[0]))
  while (seeds.length < Math.min(count, points.length)) {
    const next = points[nearest.indexOf(Math.max(...nearest))]
    seeds.push(next)
    points.forEach((point, index) => { nearest[index] = Math.min(nearest[index], point.distanceToSquared(next)) })
  }
  return seeds
}

const PIECES = 18
/** Squares per second per second, and how far from the middle the rubble may roll. */
const GRAVITY = 7
const SPREAD = [0.08, 0.34]
/** The top holds out a moment longer than the feet: seconds per square of height. */
const HOLD = 0.16
const SINK_DEPTH = 0.4

/**
 * Breaks what `actor` looks like right now into lumps that drop into a heap. Every triangle
 * goes to exactly one lump. Hide the actor and show `group` instead.
 *
 * @param target middle of the square; @param floor height of the board
 * @returns { group, place(seconds, sunk), dispose() }
 */
export function shatter({ actor, target, floor }) {
  actor.updateWorldMatrix(true, true)
  const baked = []
  actor.traverseVisible((node) => {
    if (!node.isMesh) return
    const { attributes: { position }, index } = node.geometry
    if (node.isSkinnedMesh) node.skeleton.update()
    const places = Array.from({ length: position.count }, (_, vertex) =>
      node.getVertexPosition(vertex, new Vector3()).applyMatrix4(node.matrixWorld))
    const shared = new BufferGeometry()
    shared.setAttribute('position', new BufferAttribute(new Float32Array(places.flatMap((p) => [p.x, p.y, p.z])), 3))
    if (node.geometry.attributes.uv) shared.setAttribute('uv', node.geometry.attributes.uv)
    const corners = index ? Array.from(index.array) : places.map((_, vertex) => vertex)
    shared.setIndex(corners)
    shared.computeVertexNormals()
    baked.push({ shared, places, corners, material: node.material })
  })

  const middles = baked.flatMap(({ places, corners }) =>
    Array.from({ length: corners.length / 3 }, (_, triangle) => new Vector3()
      .add(places[corners[triangle * 3]]).add(places[corners[triangle * 3 + 1]]).add(places[corners[triangle * 3 + 2]])
      .divideScalar(3)))
  const sample = middles.filter((_, index) => index % Math.ceil(middles.length / 600) === 0)
  const seeds = spreadSeeds(sample, PIECES)

  const group = new Group()
  const geometries = []
  const lumps = seeds.map(() => ({ pivot: new Group(), points: [] }))
  let triangle = 0
  for (const { shared, places, corners, material } of baked) {
    const lists = seeds.map(() => [])
    for (let start = 0; start < corners.length; start += 3, triangle += 1) {
      let best = 0
      let least = Infinity
      seeds.forEach((seed, index) => {
        const away = seed.distanceToSquared(middles[triangle])
        if (away < least) { least = away; best = index }
      })
      lists[best].push(corners[start], corners[start + 1], corners[start + 2])
    }
    lists.forEach((list, index) => {
      if (!list.length) return
      const geometry = new BufferGeometry()
      for (const [name, attribute] of Object.entries(shared.attributes)) geometry.setAttribute(name, attribute)
      geometry.setIndex(list)
      geometries.push(geometry)
      const mesh = new Mesh(geometry, material)
      mesh.frustumCulled = false
      mesh.castShadow = true
      lumps[index].pivot.add(mesh)
      const step = Math.max(1, Math.floor(list.length / 150))
      for (let i = 0; i < list.length; i += step) lumps[index].points.push(places[list[i]].clone())
    })
  }

  const falls = lumps.filter(({ points }) => points.length).map(({ pivot, points }, index) => {
    const middle = points.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(points.length)
    pivot.children.forEach((mesh) => mesh.position.copy(middle).negate())
    group.add(pivot)
    // Evenly round the square, in an order that doesn't look like one.
    const round = index * 2.39996
    const out = SPREAD[0] + (SPREAD[1] - SPREAD[0]) * Math.sqrt(((index * 7) % PIECES) / PIECES)
    const axis = new Vector3(Math.sin(round), 0.4 * Math.cos(index * 5), -Math.cos(round)).normalize()
    const lying = new Quaternion().setFromAxisAngle(axis, 1.1 + (index % 4) * 0.7)
    const lowest = Math.min(...points.map((p) => p.clone().sub(middle).applyQuaternion(lying).y))
    const rest = new Vector3(target[0] + out * Math.cos(round), floor - lowest, target[2] + out * Math.sin(round))
    const drop = Math.max(0.02, middle.y - rest.y)
    return { pivot, middle, rest, lying, wait: HOLD * Math.max(0, middle.y - floor), time: Math.sqrt((2 * drop) / GRAVITY) }
  })

  const dust = buildDust(target, floor)
  group.add(dust.group)

  return {
    group,
    place(seconds, sunk) {
      for (const { pivot, middle, rest, lying, wait, time } of falls) {
        const t = Math.min(1, Math.max(0, (seconds - wait) / time))
        const after = Math.min(1, Math.max(0, (seconds - wait - time) / 0.18))
        pivot.position.lerpVectors(middle, rest, t)
        pivot.position.y = middle.y + (rest.y - middle.y) * t * t + 0.12 * after * (1 - after) - SINK_DEPTH * sunk
        pivot.quaternion.identity().slerp(lying, t)
      }
      dust.place(seconds)
      group.visible = sunk < 1
    },
    dispose() {
      geometries.forEach((geometry) => geometry.dispose())
      baked.forEach(({ shared }) => shared.dispose())
      dust.dispose()
    },
  }
}

const PUFFS = 14
const DUST_TIME = 1.5

/** Grey clouds that roll out from the heap and fade. */
export function buildDust(target, floor, color = '#b3a998') {
  const group = new Group()
  const texture = glowTexture()
  const puffs = Array.from({ length: PUFFS }, (_, index) => {
    const material = new SpriteMaterial({ map: texture, color, transparent: true, depthWrite: false })
    const sprite = new Sprite(material)
    group.add(sprite)
    return { sprite, material, round: index * 2.39996, far: 0.2 + 0.28 * ((index * 5) % PUFFS) / PUFFS, high: 0.06 + 0.3 * ((index * 3) % PUFFS) / PUFFS }
  })
  return {
    group,
    place(seconds) {
      const t = Math.min(1, Math.max(0, (seconds - 0.12) / DUST_TIME))
      const spread = 1 - (1 - t) ** 3
      for (const { sprite, material, round, far, high } of puffs) {
        sprite.visible = t > 0 && t < 1
        sprite.position.set(
          target[0] + Math.cos(round) * far * spread,
          floor + 0.04 + high * spread,
          target[2] + Math.sin(round) * far * spread,
        )
        sprite.scale.setScalar(0.18 + 0.4 * spread)
        material.opacity = 0.5 * Math.min(1, t * 10) * (1 - t) ** 1.5
      }
    },
    dispose() {
      texture.dispose()
      puffs.forEach(({ material }) => material.dispose())
    },
  }
}
