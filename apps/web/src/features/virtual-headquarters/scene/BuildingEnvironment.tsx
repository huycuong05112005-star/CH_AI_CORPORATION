import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { BUILDING_DEPTH, BUILDING_WIDTH } from '../utils/floorConstants.js';

const TREE_POSITIONS: Array<[number, number, number]> = [
  [-12.5, 0, -7],
  [-12.5, 0, -1],
  [-12.5, 0, 5],
  [12.5, 0, -7],
  [12.5, 0, -1],
  [12.5, 0, 5],
  [-8, 0, 9.5],
  [8, 0, 9.5]
];

const BOLLARD_POSITIONS: Array<[number, number, number]> = [
  [-9.5, 0.35, 7.6],
  [-5.5, 0.35, 7.6],
  [-2.0, 0.35, 7.6],
  [2.0, 0.35, 7.6],
  [5.5, 0.35, 7.6],
  [9.5, 0.35, 7.6]
];

export function BuildingEnvironment({ isDark }: { isDark: boolean }) {
  const trunkRef = useRef<THREE.InstancedMesh | null>(null);
  const canopyRef = useRef<THREE.InstancedMesh | null>(null);
  const bollardRef = useRef<THREE.InstancedMesh | null>(null);

  const dummy = useMemo(() => new THREE.Object3D(), []);

  useEffect(() => {
    if (trunkRef.current && canopyRef.current) {
      TREE_POSITIONS.forEach(([x, y, z], idx) => {
        dummy.position.set(x, y + 0.75, z);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        trunkRef.current!.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(x, y + 2.0, z);
        dummy.scale.set(1, 1.15, 1);
        dummy.updateMatrix();
        canopyRef.current!.setMatrixAt(idx, dummy.matrix);
      });
      trunkRef.current.instanceMatrix.needsUpdate = true;
      canopyRef.current.instanceMatrix.needsUpdate = true;
    }

    if (bollardRef.current) {
      BOLLARD_POSITIONS.forEach(([x, y, z], idx) => {
        dummy.position.set(x, y, z);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        bollardRef.current!.setMatrixAt(idx, dummy.matrix);
      });
      bollardRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [dummy]);

  return (
    <group name="corporate-plaza-environment">
      {/* Plaza ground */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.35, 0]} receiveShadow>
        <planeGeometry args={[90, 90]} />
        <meshStandardMaterial
          color={isDark ? '#0b1120' : '#e2e8f0'}
          roughness={0.95}
          metalness={0.05}
        />
      </mesh>

      {/* Architectural stone plinth framing building perimeter (open cutaway on basement side) */}
      <mesh position={[0, -0.18, 0]} receiveShadow>
        <boxGeometry args={[BUILDING_WIDTH + 6, 0.3, BUILDING_DEPTH + 6]} />
        <meshStandardMaterial
          color={isDark ? '#1e293b' : '#cbd5e1'}
          roughness={0.85}
          metalness={0.1}
        />
      </mesh>

      {/* Entrance reflecting water plaza strip */}
      <mesh position={[0, -0.02, 7.3]}>
        <boxGeometry args={[10, 0.04, 1.8]} />
        <meshStandardMaterial
          color={isDark ? '#0c4a6e' : '#7dd3fc'}
          roughness={0.15}
          metalness={0.35}
        />
      </mesh>

      {/* Instanced landscape trees */}
      <instancedMesh
        ref={trunkRef}
        args={[undefined, undefined, TREE_POSITIONS.length]}
        castShadow
      >
        <cylinderGeometry args={[0.14, 0.2, 1.5, 8]} />
        <meshStandardMaterial color="#78350f" roughness={0.9} />
      </instancedMesh>
      <instancedMesh
        ref={canopyRef}
        args={[undefined, undefined, TREE_POSITIONS.length]}
        castShadow
      >
        <dodecahedronGeometry args={[0.95, 1]} />
        <meshStandardMaterial color={isDark ? '#065f46' : '#15803d'} roughness={0.8} />
      </instancedMesh>

      {/* Instanced walkway architectural bollards */}
      <instancedMesh ref={bollardRef} args={[undefined, undefined, BOLLARD_POSITIONS.length]}>
        <cylinderGeometry args={[0.08, 0.08, 0.7, 8]} />
        <meshStandardMaterial color={isDark ? '#64748b' : '#334155'} metalness={0.6} roughness={0.35} />
      </instancedMesh>
    </group>
  );
}
