import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { CutawayMode } from '../types/headquarters.types.js';
import {
  BUILDING_DEPTH,
  BUILDING_WIDTH,
  FLOOR_HEIGHT,
  getFloorWorldY
} from '../utils/floorConstants.js';

export function BuildingFacade({
  floorNumbers,
  cutawayMode,
  isDark
}: {
  floorNumbers: number[];
  cutawayMode: CutawayMode;
  isDark: boolean;
}) {
  const mullionsRef = useRef<THREE.InstancedMesh | null>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  const aboveGroundFloors = useMemo(
    () => floorNumbers.filter((f) => f >= 1),
    [floorNumbers]
  );

  const minAboveY = getFloorWorldY(1);
  const maxFloor = aboveGroundFloors.length > 0 ? Math.max(...aboveGroundFloors) : 10;
  const spanHeight = getFloorWorldY(maxFloor) + FLOOR_HEIGHT - minAboveY;
  const midY = minAboveY + spanHeight / 2;

  // 7 vertical mullions on rear + side elevations so the front cutaway remains crystal clear
  const mullionTransforms = useMemo(() => {
    const items: Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number }> = [];
    for (let i = -3; i <= 3; i += 1) {
      items.push({
        x: i * 2.4,
        y: midY,
        z: -BUILDING_DEPTH / 2 + 0.04,
        sx: 0.08,
        sy: spanHeight,
        sz: 0.08
      });
    }
    for (let j = -1; j <= 1; j += 1) {
      items.push({
        x: -BUILDING_WIDTH / 2 + 0.04,
        y: midY,
        z: j * 3.0,
        sx: 0.08,
        sy: spanHeight,
        sz: 0.08
      });
      items.push({
        x: BUILDING_WIDTH / 2 - 0.04,
        y: midY,
        z: j * 3.0,
        sx: 0.08,
        sy: spanHeight,
        sz: 0.08
      });
    }
    return items;
  }, [midY, spanHeight]);

  useEffect(() => {
    if (!mullionsRef.current) return;
    mullionTransforms.forEach((m, idx) => {
      dummy.position.set(m.x, m.y, m.z);
      dummy.scale.set(m.sx, m.sy, m.sz);
      dummy.updateMatrix();
      mullionsRef.current!.setMatrixAt(idx, dummy.matrix);
    });
    mullionsRef.current.instanceMatrix.needsUpdate = true;
  }, [mullionTransforms, dummy]);

  const glassOpacity = cutawayMode === 'ISOLATE_FLOOR' ? 0.08 : cutawayMode === 'EMPHASIZE_FLOOR' ? 0.14 : 0.22;

  return (
    <group name="building-glass-curtain-wall">
      <instancedMesh
        ref={mullionsRef}
        args={[undefined, undefined, mullionTransforms.length]}
      >
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial
          color={isDark ? '#475569' : '#64748b'}
          metalness={0.75}
          roughness={0.25}
        />
      </instancedMesh>

      {/* Rear & side architectural curtain-wall glass (front elevation left open for cutaway inspection) */}
      <mesh position={[0, midY, -BUILDING_DEPTH / 2 + 0.05]}>
        <planeGeometry args={[BUILDING_WIDTH, spanHeight]} />
        <meshPhysicalMaterial
          color={isDark ? '#1e3a8a' : '#bae6fd'}
          transparent
          opacity={glassOpacity}
          roughness={0.12}
          metalness={0.15}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
      <mesh
        position={[-BUILDING_WIDTH / 2 + 0.05, midY, 0]}
        rotation={[0, Math.PI / 2, 0]}
      >
        <planeGeometry args={[BUILDING_DEPTH, spanHeight]} />
        <meshPhysicalMaterial
          color={isDark ? '#1e3a8a' : '#bae6fd'}
          transparent
          opacity={glassOpacity}
          roughness={0.12}
          metalness={0.15}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
      <mesh
        position={[BUILDING_WIDTH / 2 - 0.05, midY, 0]}
        rotation={[0, -Math.PI / 2, 0]}
      >
        <planeGeometry args={[BUILDING_DEPTH, spanHeight]} />
        <meshPhysicalMaterial
          color={isDark ? '#1e3a8a' : '#bae6fd'}
          transparent
          opacity={glassOpacity}
          roughness={0.12}
          metalness={0.15}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
    </group>
  );
}
