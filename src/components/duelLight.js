import { AdditiveBlending, Group, Sprite, SpriteMaterial, Vector3 } from 'three'
import { COLORS, glowTexture } from './spell.js'

const BEADS = 12
const SPARKS = 16

/** Two streams of magic, each in its queen's colour, and the ball of light where they meet. */
export function buildDuelLight(ours, theirs) {
  const group = new Group()
  const texture = glowTexture()
  const made = []
  const glow = (color, extra) => {
    const material = new SpriteMaterial({ map: texture, color, transparent: true, depthWrite: false, ...extra })
    made.push(material)
    const sprite = new Sprite(material)
    group.add(sprite)
    return sprite
  }
  const streams = [ours, theirs].map((color) => ({
    halo: Array.from({ length: BEADS }, () => glow(COLORS[color].glow)),
    core: Array.from({ length: BEADS }, () => glow(COLORS[color].core)),
    tip: glow(COLORS[color].glow),
  }))
  const balls = [glow(COLORS[ours].glow), glow(COLORS[theirs].glow)]
  const heart = glow('#ffffff', { blending: AdditiveBlending })
  heart.renderOrder = 2
  const sparks = Array.from({ length: SPARKS }, (_, index) => ({
    sprite: glow(COLORS[index % 2 ? ours : theirs].core), round: index * 2.39996, start: index / SPARKS,
  }))
  const show = (sprite, at, size, opacity) => {
    sprite.visible = opacity > 0.002
    sprite.position.copy(at)
    sprite.scale.setScalar(size)
    sprite.material.opacity = opacity
  }

  return {
    group,
    /** @param magic from hexPose; @param crystals where both crystals are (ours, theirs), in the group */
    place({ gather, strength, push }, crystals, seconds) {
      const meet = crystals[0].clone().lerp(crystals[1], 0.5 + 0.5 * push)
      const along = crystals[1].clone().sub(crystals[0]).normalize()
      const aside = new Vector3(-along.z, 0, along.x)
      const flicker = 1 + 0.12 * Math.sin(seconds * 47) + 0.08 * Math.sin(seconds * 31)
      streams.forEach(({ halo, core, tip }, side) => {
        const from = crystals[side]
        show(tip, from, 0.12 + 0.3 * gather * flicker, strength > 0 || gather < 1 ? 0.8 * gather : 0)
        for (let bead = 0; bead < BEADS; bead += 1) {
          const share = (bead + 0.5) / BEADS
          const wave = 0.03 * Math.sin(share * 9 - seconds * 22 + side * 2) * Math.sin(Math.PI * share)
          const at = from.clone().lerp(meet, share).addScaledVector(aside, wave)
          at.y += wave * 0.7
          show(halo[bead], at, 0.17 * flicker, 0.55 * strength)
          show(core[bead], at, 0.07, 0.95 * strength)
        }
      })
      balls.forEach((ball, side) => {
        const at = meet.clone().addScaledVector(along, (side ? 1 : -1) * 0.05)
        show(ball, at, 0.46 * flicker, 0.75 * strength)
      })
      show(heart, meet, 0.3 * flicker, strength)
      sparks.forEach(({ sprite, round, start }) => {
        const life = (start + seconds * 2.2) % 1
        const at = meet.clone()
          .addScaledVector(aside, Math.cos(round) * 0.38 * life)
          .addScaledVector(along, Math.sin(round * 3) * 0.12 * life)
        at.y += Math.sin(round) * 0.38 * life - 0.15 * life * life
        show(sprite, at, 0.07 * (1 - 0.5 * life), strength * (1 - life))
      })
    },
    dispose() {
      texture.dispose()
      made.forEach((material) => material.dispose())
    },
  }
}
