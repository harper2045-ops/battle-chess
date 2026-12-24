import { useEffect, useMemo } from 'react'
import { CanvasTexture, SRGBColorSpace } from 'three'

// Original, deterministic materials: no image downloads or per-frame texture work.
function woodTexture(base, horizontal = false) {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 512
  const context = canvas.getContext('2d')
  const pixels = context.createImageData(canvas.width, canvas.height)

  for (let y = 0; y < canvas.height; y += 1) {
    for (let x = 0; x < canvas.width; x += 1) {
      const bend = x + 6 * Math.sin(y * 0.012) + 2 * Math.sin(y * 0.039)
      const grain = Math.sin(bend * 0.65) * 3 + Math.sin(bend * 1.8) * 1.5
      const figure = Math.sin(bend * 0.23 + Math.sin(y * 0.006)) * 2.5
      const noise = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
      const variation = grain + figure + (noise - Math.floor(noise) - 0.5) * 5
      const index = (y * canvas.width + x) * 4
      base.forEach((channel, i) => { pixels.data[index + i] = channel + variation })
      pixels.data[index + 3] = 255
    }
  }

  context.putImageData(pixels, 0, 0)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 4
  texture.center.set(0.5, 0.5)
  texture.rotation = horizontal ? Math.PI / 2 : 0
  return texture
}

function shadowTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const context = canvas.getContext('2d')
  const gradient = context.createRadialGradient(32, 32, 4, 32, 32, 32)
  gradient.addColorStop(0, 'rgba(0, 0, 0, 0.65)')
  gradient.addColorStop(0.45, 'rgba(0, 0, 0, 0.28)')
  gradient.addColorStop(1, 'rgba(0, 0, 0, 0)')
  context.fillStyle = gradient
  context.fillRect(0, 0, 64, 64)
  return new CanvasTexture(canvas)
}

export function useBoardWood() {
  const textures = useMemo(() => ({
    maple: woodTexture([190, 179, 159]),
    walnut: woodTexture([101, 77, 59], true),
    frame: woodTexture([108, 77, 51]),
    shadow: shadowTexture(),
  }), [])

  useEffect(() => () => {
    Object.values(textures).forEach((texture) => texture.dispose())
  }, [textures])

  return textures
}

