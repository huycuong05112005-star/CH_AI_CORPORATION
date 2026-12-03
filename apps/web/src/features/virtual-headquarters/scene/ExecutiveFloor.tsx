import type { HeadquartersExecutiveZoneDto } from '@ch/contracts';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { getOrCreateSignTexture } from '../utils/canvasTextures.js';
import { BUILDING_DEPTH, BUILDING_WIDTH, SLAB_THICKNESS } from '../utils/floorConstants.js';
import { DepartmentPicking } from './DepartmentPicking.js';

export function ExecutiveFloor({
  zone,
  selected,
  dimmed,
  isDark,
  onSelect
}: {
  zone: HeadquartersExecutiveZoneDto;
  selected: boolean;
  dimmed: boolean;
  isDark: boolean;
  onSelect: () => void;
}) {
  const [hovered, setHovered] = useState(false);
  const chairsRef = useRef<THREE.InstancedMesh | null>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  const chairCount = 8;
  useEffect(() => {
    if (!chairsRef.current) return;
    for (let i = 0; i < chairCount; i += 1) {
      const side = i < 4 ? -1.35 : 1.35;
      const offsetX = -2.1 + (i % 4) * 1.4;
      dummy.position.set(offsetX, 0.35, side);
      dummy.updateMatrix();
      chairsRef.current.setMatrixAt(i, dummy.matrix);
    }
    chairsRef.current.instanceMatrix.needsUpdate = true;
  }, [dummy]);

  const signTexture = useMemo(
    () =>
      getOrCreateSignTexture({
        cacheKey: `f10-exec-${zone.humanExecutives.length}-${zone.executiveAgents.length}-${isDark ? 'd' : 'l'}`,
        badge: 'F10 · EXECUTIVE ZONE',
        title: 'Executive Management',
        subtitle: `${zone.humanExecutives.length} Owner/Admins · ${zone.executiveAgents.length} Exec AI Blueprints`,
        accentHex: '#1d4ed8',
        isDark
      }),
    [zone.humanExecutives.length, zone.executiveAgents.length, isDark]
  );

  return (
    <group position={[0, SLAB_THICKNESS / 2, 0]} name="floor-10-executive">
      <DepartmentPicking onSelect={onSelect} onHoverChange={setHovered}>
        {/* Executive lounge deck */}
        <mesh position={[0, 0.03, 0.2]} receiveShadow>
          <boxGeometry args={[BUILDING_WIDTH - 0.5, 0.06, BUILDING_DEPTH - 0.7]} />
          <meshStandardMaterial
            color={selected ? '#1e40af' : hovered ? '#1e3a8a' : isDark ? '#0f172a' : '#e2e8f0'}
            transparent={dimmed}
            opacity={dimmed ? 0.35 : 1}
            roughness={0.4}
            metalness={0.25}
          />
        </mesh>

        {/* Executive Gold/Royal Blue trim */}
        <mesh position={[0, 0.09, BUILDING_DEPTH / 2 - 0.08]}>
          <boxGeometry args={[BUILDING_WIDTH - 0.3, 0.14, 0.14]} />
          <meshStandardMaterial color="#1d4ed8" metalness={0.4} roughness={0.3} />
        </mesh>

        {/* Penthouse boardroom table */}
        <mesh position={[0, 0.48, 0]} castShadow>
          <boxGeometry args={[6.4, 0.1, 2.0]} />
          <meshStandardMaterial color={isDark ? '#1e293b' : '#334155'} roughness={0.25} metalness={0.3} />
        </mesh>

        {/* Instanced executive seating */}
        <instancedMesh ref={chairsRef} args={[undefined, undefined, chairCount]}>
          <boxGeometry args={[0.52, 0.62, 0.52]} />
          <meshStandardMaterial color="#2563eb" roughness={0.5} />
        </instancedMesh>

        {/* Glass balcony balustrade */}
        <mesh position={[0, 0.52, BUILDING_DEPTH / 2 - 0.18]}>
          <boxGeometry args={[BUILDING_WIDTH - 0.8, 0.8, 0.06]} />
          <meshPhysicalMaterial
            color="#93c5fd"
            transparent
            opacity={0.28}
            roughness={0.1}
            depthWrite={false}
          />
        </mesh>

        {/* Executive Floor Sign */}
        <mesh position={[-BUILDING_WIDTH / 2 + 2.8, 1.15, BUILDING_DEPTH / 2 + 0.06]}>
          <planeGeometry args={[4.6, 0.94]} />
          <meshBasicMaterial map={signTexture} />
        </mesh>
      </DepartmentPicking>
    </group>
  );
}
