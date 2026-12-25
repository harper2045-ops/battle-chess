import { useEffect, useMemo } from 'react'
import { RoundedBox } from '@react-three/drei'
import { BufferGeometry, CanvasTexture, Float32BufferAttribute, SRGBColorSpace } from 'three'

function frameRail() {
  const geometry = new BufferGeometry()
  // A mitred trapezoid. Rotate it for the other three rails.
  geometry.setAttribute('position', new Float32BufferAttribute([
    -4.67, 0.045, 4.67, 4.67, 0.045, 4.67,
    4.06, 0.045, 4.06, -4.06, 0.045, 4.06,
  ], 3))
  geometry.setAttribute('uv', new Float32BufferAttribute([0, 0, 0, 1, 1, 1, 1, 0], 2))
  geometry.setIndex([0, 1, 2, 0, 2, 3])
  geometry.computeVertexNormals()
  return geometry
}

function Coordinates() {
  const glyphs = useMemo(() => 'abcdefgh12345678'.split('').map((text) => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 64
    const context = canvas.getContext('2d')
    context.fillStyle = '#d5bc90'
    context.font = '400 42px Georgia, serif'
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.fillText(text, 32, 33)
    const texture = new CanvasTexture(canvas)
    texture.colorSpace = SRGBColorSpace
    return texture
  }), [])

  useEffect(() => () => glyphs.forEach((texture) => texture.dispose()), [glyphs])

  return Array.from({ length: 8 }, (_, index) => {
    const position = index - 3.5
    return [
      [position, 4.34, glyphs[index], 0],
      [position, -4.34, glyphs[index], Math.PI],
      [-4.34, -position, glyphs[index + 8], -Math.PI / 2],
      [4.34, -position, glyphs[index + 8], Math.PI / 2],
    ].map(([x, z, map, turn], edge) => (
      <mesh key={`${index}-${edge}`} position={[x, 0.052, z]} rotation={[-Math.PI / 2, 0, turn]}>
        <planeGeometry args={[0.19, 0.19]} />
        <meshBasicMaterial map={map} transparent opacity={0.8} depthWrite={false} />
      </mesh>
    ))
  })
}

export function BoardStage({ textures, orientation = 'w' }) {
  const rail = useMemo(frameRail, [])
  useEffect(() => () => rail.dispose(), [rail])

  return (
    <>
      <hemisphereLight args={['#fff2dc', '#373b40', 1.35]} />
      {/* The lights follow the player's side, or the frame glares from Black's seat. */}
      <group rotation-y={orientation === 'b' ? Math.PI : 0}>
        <directionalLight position={[-3, 8, 5]} intensity={2.1} color="#fff2df" />
        <directionalLight position={[5, 4, -4]} intensity={0.65} color="#d5e4f3" />
      </group>
      <mesh position-y={-0.39} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[200, 200]} />
        <meshStandardMaterial color="#282a2b" roughness={1} />
      </mesh>
      <mesh position-y={-0.38} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[14.5, 14.5]} />
        <meshBasicMaterial map={textures.shadow} transparent opacity={0.85} depthWrite={false} />
      </mesh>
      <RoundedBox args={[9.4, 0.29, 9.4]} position-y={-0.18} radius={0.055} smoothness={2}>
        <meshStandardMaterial color="#4b2c19" roughness={0.38} />
      </RoundedBox>
      <RoundedBox args={[9.34, 0.12, 9.34]} position-y={-0.035} radius={0.025} smoothness={2}>
        <meshStandardMaterial map={textures.frame} roughness={0.35} />
      </RoundedBox>
      {[0, 1, 2, 3].map((side) => (
        <group key={side} rotation-y={side * Math.PI / 2}>
          <mesh geometry={rail}>
            <meshPhysicalMaterial map={textures.frame} roughness={0.34} clearcoat={0.28} clearcoatRoughness={0.32} />
          </mesh>
          <mesh position={[0, 0.047, 4.025]}>
            <boxGeometry args={[8.1, 0.012, 0.035]} />
            <meshStandardMaterial color="#302218" roughness={0.42} />
          </mesh>
          <mesh position={[0, 0.048, 4.075]}>
            <boxGeometry args={[8.15, 0.008, 0.012]} />
            <meshStandardMaterial color="#b99d69" roughness={0.4} metalness={0.15} />
          </mesh>
        </group>
      ))}
      <Coordinates />
    </>
  )
}
