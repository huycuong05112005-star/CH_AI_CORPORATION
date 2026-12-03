import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import {
  BUILDING_DEPTH,
  BUILDING_WIDTH,
  FLOOR_HEIGHT,
  getFloorWorldY
} from '../utils/floorConstants.js';
import {
  disposeCachedSignTextures,
  getOrCreateSignTexture
} from '../utils/canvasTextures.js';

export function BuildingStructure({
  maxFloorNumber,
  organizationName,
  isDark
}: {
  maxFloorNumber: number;
  organizationName: string;
  isDark: boolean;
}) {
  const columnsRef = useRef<THREE.InstancedMesh | null>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  const topY = getFloorWorldY(maxFloorNumber) + FLOOR_HEIGHT;
  const basementY = getFloorWorldY(0);
  const totalSpanHeight = topY - basementY;
  const midY = basementY + totalSpanHeight / 2;

  const columnOffsets: Array<[number, number]> = useMemo(() => {
    const hw = BUILDING_WIDTH / 2 - 0.15;
    const hd = BUILDING_DEPTH / 2 - 0.15;
    return [
      [-hw, -hd],
      [0, -hd],
      [hw, -hd],
      [-hw, hd],
      [hw, hd],
      [-hw, 0],
      [hw, 0]
    ];
  }, []);

  useEffect(() => {
    if (!columnsRef.current) return;
    columnOffsets.forEach(([x, z], idx) => {
      dummy.position.set(x, midY, z);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      columnsRef.current!.setMatrixAt(idx, dummy.matrix);
    });
    columnsRef.current.instanceMatrix.needsUpdate = true;
  }, [columnOffsets, dummy, midY]);

  const crownTexture = useMemo(
    () =>
      getOrCreateSignTexture({
        cacheKey: `crown-${organizationName}-${isDark ? 'd' : 'l'}`,
        badge: 'CORPORATE HQ',
        title: organizationName,
        subtitle: 'AI Operating System · Digital Headquarters',
        accentHex: '#2563eb',
        isDark
      }),
    [organizationName, isDark]
  );

  useEffect(() => {
    return () => {
      disposeCachedSignTextures();
    };
  }, []);

  return (
    <group name="building-structural-core">
      {/* Central elevator & technical service core */}
      <mesh position={[0, midY, -BUILDING_DEPTH / 2 + 1.3]} castShadow receiveShadow>
        <boxGeometry args={[3.4, totalSpanHeight, 2.2]} />
        <meshStandardMaterial
          color={isDark ? '#1e293b' : '#64748b'}
          roughness={0.6}
          metalness={0.25}
        />
      </mesh>

      {/* Instanced perimeter architectural structural columns */}
      <instancedMesh
        ref={columnsRef}
        args={[undefined, undefined, columnOffsets.length]}
        castShadow
      >
        <boxGeometry args={[0.38, totalSpanHeight, 0.38]} />
        <meshStandardMaterial
          color={isDark ? '#334155' : '#475569'}
          metalness={0.5}
          roughness={0.4}
        />
      </instancedMesh>

      {/* Rooftop slab & architectural mechanical penthouse */}
      <mesh position={[0, topY + 0.14, 0]} castShadow receiveShadow>
        <boxGeometry args={[BUILDING_WIDTH + 0.5, 0.28, BUILDING_DEPTH + 0.5]} />
        <meshStandardMaterial
          color={isDark ? '#1e293b' : '#334155'}
          metalness={0.4}
          roughness={0.5}
        />
      </mesh>
      <mesh position={[0, topY + 0.78, -1.6]} castShadow>
        <boxGeometry args={[6.2, 1.0, 3.8]} />
        <meshStandardMaterial
          color={isDark ? '#0f172a' : '#475569'}
          metalness={0.45}
          roughness={0.45}
        />
      </mesh>

      {/* Crown signage */}
      <mesh position={[0, topY + 0.85, BUILDING_DEPTH / 2 + 0.12]}>
        <planeGeometry args={[5.4, 1.1]} />
        <meshBasicMaterial map={crownTexture} />
      </mesh>
    </group>
  );
}
