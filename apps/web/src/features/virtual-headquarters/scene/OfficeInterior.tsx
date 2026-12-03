import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';

export function OfficeInterior({
  suiteWidth,
  suiteDepth,
  accentHex,
  isDark,
  workstationCount
}: {
  suiteWidth: number;
  suiteDepth: number;
  accentHex: string;
  isDark: boolean;
  workstationCount: number;
}) {
  const desksRef = useRef<THREE.InstancedMesh | null>(null);
  const chairsRef = useRef<THREE.InstancedMesh | null>(null);
  const monitorsRef = useRef<THREE.InstancedMesh | null>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  const clampedWorkstations = Math.max(2, Math.min(8, workstationCount));
  const deskPositions = useMemo(() => {
    const positions: Array<[number, number]> = [];
    const cols = Math.min(4, Math.max(2, Math.floor((suiteWidth - 4.5) / 2.2)));
    const startX = -suiteWidth / 2 + 1.8;
    for (let i = 0; i < clampedWorkstations; i += 1) {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = startX + col * 2.1;
      const z = -suiteDepth / 2 + 2.8 + row * 2.5;
      if (x < suiteWidth / 2 - 3.6) {
        positions.push([x, z]);
      }
    }
    return positions;
  }, [clampedWorkstations, suiteDepth, suiteWidth]);

  useEffect(() => {
    if (!desksRef.current || !chairsRef.current || !monitorsRef.current) return;
    deskPositions.forEach(([x, z], idx) => {
      dummy.position.set(x, 0.42, z);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      desksRef.current!.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(x, 0.28, z + 0.55);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      chairsRef.current!.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(x, 0.72, z - 0.12);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      monitorsRef.current!.setMatrixAt(idx, dummy.matrix);
    });
    desksRef.current.instanceMatrix.needsUpdate = true;
    chairsRef.current.instanceMatrix.needsUpdate = true;
    monitorsRef.current.instanceMatrix.needsUpdate = true;
  }, [deskPositions, dummy]);

  const count = Math.max(1, deskPositions.length);

  return (
    <group name="office-interior-furniture">
      {/* Conference zone table on right side of suite */}
      <group position={[suiteWidth / 2 - 2.1, 0, 1.1]}>
        <mesh position={[0, 0.42, 0]} castShadow receiveShadow>
          <boxGeometry args={[2.5, 0.08, 1.4]} />
          <meshStandardMaterial
            color={isDark ? '#334155' : '#94a3b8'}
            roughness={0.45}
            metalness={0.2}
          />
        </mesh>
        <mesh position={[0, 0.2, 0]}>
          <boxGeometry args={[0.9, 0.36, 0.5]} />
          <meshStandardMaterial color={isDark ? '#1e293b' : '#475569'} />
        </mesh>
        {/* Subtle glass conference partition */}
        <mesh position={[-1.45, 0.95, 0]}>
          <boxGeometry args={[0.05, 1.75, 2.8]} />
          <meshPhysicalMaterial
            color={accentHex}
            transparent
            opacity={0.22}
            roughness={0.15}
            depthWrite={false}
          />
        </mesh>
        {/* Architectural door frame */}
        <mesh position={[-1.45, 0.9, 1.65]}>
          <boxGeometry args={[0.08, 1.7, 0.65]} />
          <meshStandardMaterial color={accentHex} metalness={0.3} roughness={0.4} />
        </mesh>
      </group>

      {/* Instanced ergonomic workstation desks */}
      <instancedMesh ref={desksRef} args={[undefined, undefined, count]} castShadow>
        <boxGeometry args={[1.45, 0.08, 0.72]} />
        <meshStandardMaterial
          color={isDark ? '#475569' : '#e2e8f0'}
          roughness={0.5}
          metalness={0.15}
        />
      </instancedMesh>

      {/* Instanced chairs */}
      <instancedMesh ref={chairsRef} args={[undefined, undefined, count]}>
        <boxGeometry args={[0.45, 0.48, 0.45]} />
        <meshStandardMaterial color={accentHex} roughness={0.7} />
      </instancedMesh>

      {/* Instanced crisp workstation displays */}
      <instancedMesh ref={monitorsRef} args={[undefined, undefined, count]}>
        <boxGeometry args={[0.72, 0.42, 0.05]} />
        <meshStandardMaterial
          color={isDark ? '#0f172a' : '#1e293b'}
          metalness={0.6}
          roughness={0.3}
        />
      </instancedMesh>
    </group>
  );
}
