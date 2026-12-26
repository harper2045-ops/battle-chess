import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { AdditiveBlending, CanvasTexture } from 'three'
import { squareToWorld } from '../battle/captureAnimation.js'

function useSoftGlow() {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 64
    const context = canvas.getContext('2d')
    const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32)
    gradient.addColorStop(0, 'rgba(255, 255, 255, 1)')
    gradient.addColorStop(0.55, 'rgba(255, 255, 255, 0.6)')
    gradient.addColorStop(1, 'rgba(255, 255, 255, 0)')
    context.fillStyle = gradient
    context.fillRect(0, 0, 64, 64)
    return new CanvasTexture(canvas)
  }, [])

  useEffect(() => () => texture.dispose(), [texture])
  return texture
}

/** Red under a king in check: the only check signal on the play screen. */
export function CheckGlow({ square, reducedMotion }) {
  const material = useRef()
  const texture = useSoftGlow()
  const [x, , z] = squareToWorld(square)

  useFrame(({ clock }) => {
    if (reducedMotion) return
    material.current.opacity = 0.8 + 0.2 * Math.sin(clock.elapsedTime * 4)
  })

  return (
    <group position={[x, 0, z]}>
      <mesh position-y={0.05} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[0.985, 0.985]} />
        <meshBasicMaterial color="#d3140c" transparent opacity={0.6} depthWrite={false} />
      </mesh>
      <mesh position-y={0.058} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[1.7, 1.7]} />
        <meshBasicMaterial
          ref={material}
          map={texture}
          color="#ff2a16"
          transparent
          opacity={0.9}
          blending={AdditiveBlending}
          depthWrite={false}
        />
      </mesh>
    </group>
  )
}

/** Blue on the square to move from and the square to move to. */
export function HintGlow({ hint }) {
  const texture = useSoftGlow()
  return [hint.from, hint.to].map((square) => {
    const [x, , z] = squareToWorld(square)
    return (
      <group key={square} position={[x, 0, z]}>
        <mesh position-y={0.048} rotation-x={-Math.PI / 2}>
          <planeGeometry args={[0.985, 0.985]} />
          <meshBasicMaterial color="#1c8cff" transparent opacity={0.6} depthWrite={false} />
        </mesh>
        <mesh position-y={0.057} rotation-x={-Math.PI / 2}>
          <planeGeometry args={[1.45, 1.45]} />
          <meshBasicMaterial
            map={texture}
            color="#2f9dff"
            transparent
            opacity={0.55}
            blending={AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
      </group>
    )
  })
}

/** Faint light along the back rank of the side to move (Human vs Human). */
export function TurnGlow({ color }) {
  const texture = useSoftGlow()
  return (
    <mesh position={[0, 0.056, color === 'w' ? 4.15 : -4.15]} rotation-x={-Math.PI / 2}>
      <planeGeometry args={[9, 0.75]} />
      <meshBasicMaterial
        map={texture}
        color="#ffd27a"
        transparent
        opacity={0.35}
        blending={AdditiveBlending}
        depthWrite={false}
      />
    </mesh>
  )
}
