import { Vector3 } from 'three'

/** The head, on every unit. */
export function highestBone(actor) {
  let best = null
  let top = -Infinity
  const at = new Vector3()
  actor.traverse((node) => {
    if (!node.isBone) return
    node.getWorldPosition(at)
    if (at.y > top) {
      top = at.y
      best = node
    }
  })
  return best
}

/** Middle of the hand: the wrist and the bones it carries. */
export function palm(hand, out) {
  hand.getWorldPosition(out)
  const at = new Vector3()
  let count = 1
  for (const child of hand.children) {
    if (!child.isBone) continue
    out.add(child.getWorldPosition(at))
    count += 1
  }
  return out.divideScalar(count)
}
