'use client';
import { Canvas, useFrame } from '@react-three/fiber';
import { Float, MeshTransmissionMaterial, Environment, ContactShadows } from '@react-three/drei';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';

function Sculpture() {
  const group = useRef<THREE.Group>(null);
  const orbit = useRef<THREE.Mesh>(null);
  const core = useRef<THREE.Mesh>(null);
  const reduced = useMemo(() => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches, []);
  useFrame(({ pointer }, delta) => {
    if (!group.current || reduced) return;
    group.current.rotation.y += delta * 0.045;
    group.current.rotation.x = THREE.MathUtils.damp(group.current.rotation.x, pointer.y * 0.07, 1.2, delta);
    group.current.rotation.z = THREE.MathUtils.damp(group.current.rotation.z, -pointer.x * 0.05, 1.2, delta);
    if (orbit.current) orbit.current.rotation.z += delta * 0.12;
    if (core.current) core.current.rotation.y -= delta * 0.07;
  });
  return <group ref={group}>
    <mesh ref={orbit} rotation={[0.76,0.3,0.28]}><torusGeometry args={[1.58,0.022,16,180]}/><meshStandardMaterial color="#C86D3B" metalness={0.86} roughness={0.28}/></mesh>
    <mesh rotation={[1.06,-0.45,-0.35]}><torusGeometry args={[1.32,0.012,12,160]}/><meshStandardMaterial color="#C4D7CD" metalness={0.7} roughness={0.3}/></mesh>
    <mesh ref={core} position={[0,0,0]}><icosahedronGeometry args={[0.88,2]}/><MeshTransmissionMaterial backside backsideThickness={0.24} thickness={0.65} roughness={0.08} transmission={0.96} ior={1.23} chromaticAberration={0.035} anisotropy={0.16} color="#92BEA9" distortion={0.08} distortionScale={0.12} temporalDistortion={0.05} /></mesh>
    <Float speed={reduced?0:0.8} rotationIntensity={reduced?0:0.12} floatIntensity={reduced?0:0.15}><mesh position={[1.3,0.74,0.3]}><sphereGeometry args={[0.14,32,32]}/><meshStandardMaterial color="#C86D3B" metalness={0.9} roughness={0.24}/></mesh></Float>
    <Float speed={reduced?0:0.55} rotationIntensity={reduced?0:0.08} floatIntensity={reduced?0:0.12}><mesh position={[-1.37,-0.6,0.5]}><octahedronGeometry args={[0.14,0]}/><meshStandardMaterial color="#0F3D2E" metalness={0.75} roughness={0.24}/></mesh></Float>
    <mesh position={[0.82,-1.04,-0.1]}><sphereGeometry args={[0.075,24,24]}/><meshStandardMaterial color="#E0A17E" metalness={0.8} roughness={0.2}/></mesh>
  </group>;
}
export default function HeroScene() {
  return <div className="hero-canvas" aria-label="An animated glass and metallic MH-inspired sculpture"><Canvas dpr={[1,1.5]} camera={{position:[0,0,5.6],fov:34}} gl={{alpha:true,antialias:true}}><ambientLight intensity={0.72}/><directionalLight position={[3,4,4]} intensity={2.1} color="#F4E5CF"/><pointLight position={[-3,-1,2]} intensity={18} color="#367A64"/><pointLight position={[2,2,-3]} intensity={16} color="#CB764C"/><Sculpture/><Environment preset="studio"/><ContactShadows position={[0,-1.7,0]} opacity={0.25} scale={5} blur={2.5} far={3}/></Canvas></div>;
}
