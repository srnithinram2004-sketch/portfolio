import { useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import type { Group, Mesh } from 'three';

function Shape({ position, color, speed, kind, size }: { position: [number, number, number]; color: string; speed: number; kind: 'gem' | 'ring' | 'orb'; size: number }) {
  const ref = useRef<Mesh>(null);
  useFrame(({ clock }) => {
    const m = ref.current;
    if (!m) return;
    const t = clock.elapsedTime * speed;
    m.rotation.set(t * 0.4, t * 0.6, 0);
    m.position.y = position[1] + Math.sin(t) * 0.18;
  });
  return (
    <mesh ref={ref} position={position}>
      {kind === 'gem' ? <icosahedronGeometry args={[size, 0]} /> : kind === 'ring' ? <torusGeometry args={[size, size * 0.16, 20, 64]} /> : <sphereGeometry args={[size, 32, 32]} />}
      <meshStandardMaterial color={color} roughness={0.22} metalness={0.55} flatShading={kind === 'gem'} />
    </mesh>
  );
}

function Orbit() {
  const group = useRef<Group>(null);
  useFrame(({ pointer }) => {
    const g = group.current;
    if (!g) return;
    g.rotation.y += (pointer.x * 0.35 - g.rotation.y) * 0.04;
    g.rotation.x += (-pointer.y * 0.25 - g.rotation.x) * 0.04;
  });
  return (
    <group ref={group} position={[0, 0.7, 0]}>
      <Shape kind="gem" size={1.25} position={[0, 0, 0]} color="#6d5efc" speed={0.45} />
      <Shape kind="ring" size={2.05} position={[0, 0, 0]} color="#22c7e8" speed={0.3} />
      <Shape kind="orb" size={0.34} position={[-2.2, 1.4, 0.4]} color="#e24d8b" speed={0.9} />
      <Shape kind="orb" size={0.22} position={[2.3, -1.3, 0.8]} color="#f2a600" speed={1.2} />
      <Shape kind="gem" size={0.45} position={[2.1, 1.5, -0.8]} color="#22c7e8" speed={0.8} />
    </group>
  );
}

export default function Scene() {
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  return (
    <Canvas camera={{ position: [0, 0, 9], fov: 50 }} dpr={[1, 1.6]} frameloop={still ? 'demand' : 'always'} aria-hidden="true">
      <ambientLight intensity={0.7} />
      <directionalLight position={[4, 5, 5]} intensity={2.2} />
      <pointLight position={[-5, -3, 2]} intensity={40} color="#6d5efc" />
      <Orbit />
    </Canvas>
  );
}
