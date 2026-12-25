import { describe, expect, it } from 'vitest'
import { PerspectiveCamera, Vector3 } from 'three'
import { getBoardCamera } from './boardCamera.js'

function project(view, aspect, point) {
  const camera = new PerspectiveCamera(view.fov, aspect, 0.1, 200)
  camera.position.set(...view.position)
  camera.lookAt(...view.target)
  camera.updateMatrixWorld()
  return new Vector3(...point).project(camera)
}

const corners = [[-4.7, 0, -4.7], [4.7, 0, -4.7], [-4.7, 0, 4.7], [4.7, 0, 4.7]]

describe('board camera', () => {
  it.each([16 / 9, 16 / 10, 21 / 9, 4 / 3, 1, 9 / 16])(
    'keeps the board and back-row heads on screen at aspect %f',
    (aspect) => {
      for (const orientation of ['w', 'b']) {
        const view = getBoardCamera({ aspect, orientation })
        const back = orientation === 'w' ? -3.5 : 3.5
        for (const point of [...corners, [-3.9, 1.25, back], [3.9, 1.25, back]]) {
          const { x, y } = project(view, aspect, point)
          expect(Math.abs(x)).toBeLessThanOrEqual(1)
          expect(Math.abs(y)).toBeLessThanOrEqual(1)
        }
      }
    },
  )

  it('uses the full screen height on a wide screen', () => {
    const view = getBoardCamera({ aspect: 16 / 9 })
    expect(project(view, 16 / 9, [0, 0, 4.7]).y).toBeCloseTo(-0.985, 2)
    expect(project(view, 16 / 9, [0, 1.25, -3.5]).y).toBeGreaterThan(0.9)
  })

  it('sits on the side of the player at the bottom', () => {
    const white = getBoardCamera({ aspect: 1.6, orientation: 'w' })
    const black = getBoardCamera({ aspect: 1.6, orientation: 'b' })
    expect(white.position[2]).toBeGreaterThan(0)
    expect(black.position[2]).toBeCloseTo(-white.position[2])
  })
})
