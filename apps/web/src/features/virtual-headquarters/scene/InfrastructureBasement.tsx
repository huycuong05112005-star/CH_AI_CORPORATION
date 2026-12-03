import type { HeadquartersInfrastructureSummaryDto } from '@ch/contracts';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { getOrCreateSignTexture } from '../utils/canvasTextures.js';
import { BUILDING_DEPTH, BUILDING_WIDTH, SLAB_THICKNESS } from '../utils/floorConstants.js';
import { DepartmentPicking } from './DepartmentPicking.js';

export function InfrastructureBasement({
  infrastructure,
  selected,
  dimmed,
  isDark,
  onSelect
}: {
  infrastructure: HeadquartersInfrastructureSummaryDto;
  selected: boolean;
  dimmed: boolean;
  isDark: boolean;
  onSelect: () => void;
}) {
  const [hovered, setHovered] = useState(false);
  const racksRef = useRef<THREE.InstancedMesh | null>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  const rackPositions = useMemo(() => {
    const items: Array<[number, number]> = [];
    for (let i = -3; i <= 3; i += 1) {
      if (i !== 0) {
        items.push([i * 1.9, -0.8]);
        items.push([i * 1.9, 1.4]);
      }
    }
    return items;
  }, []);

  useEffect(() => {
    if (!racksRef.current) return;
    rackPositions.forEach(([x, z], idx) => {
      dummy.position.set(x, 0.9, z);
      dummy.updateMatrix();
      racksRef.current!.setMatrixAt(idx, dummy.matrix);
    });
    racksRef.current.instanceMatrix.needsUpdate = true;
  }, [rackPositions, dummy]);

  const subtitle = infrastructure.authorized
    ? `API: ${infrastructure.apiStatus} · PG18: ${infrastructure.postgres?.status} · Valkey 9: ${infrastructure.valkey?.status}`
    : 'Telemetry restricted to Organization Admin';

  const statusHex = !infrastructure.authorized
    ? '#64748b'
    : infrastructure.apiStatus === 'up' && infrastructure.postgres?.status === 'up'
      ? '#059669'
      : '#d97706';

  const signTexture = useMemo(
    () =>
      getOrCreateSignTexture({
        cacheKey: `b1-infra-${infrastructure.authorized}-${infrastructure.apiStatus}-${infrastructure.postgres?.status}-${infrastructure.valkey?.status}-${isDark ? 'd' : 'l'}`,
        badge: 'B1 · INFRASTRUCTURE',
        title: 'Infrastructure Center',
        subtitle,
        accentHex: statusHex,
        isDark
      }),
    [
      infrastructure.authorized,
      infrastructure.apiStatus,
      infrastructure.postgres?.status,
      infrastructure.valkey?.status,
      subtitle,
      statusHex,
      isDark
    ]
  );

  return (
    <group position={[0, SLAB_THICKNESS / 2, 0]} name="basement-b1-infrastructure">
      <DepartmentPicking onSelect={onSelect} onHoverChange={setHovered}>
        <mesh position={[0, 0.03, 0]} receiveShadow>
          <boxGeometry args={[BUILDING_WIDTH - 0.3, 0.06, BUILDING_DEPTH - 0.4]} />
          <meshStandardMaterial
            color={selected ? '#1e3a8a' : hovered ? '#1e293b' : '#0f172a'}
            transparent={dimmed}
            opacity={dimmed ? 0.35 : 1}
            roughness={0.8}
          />
        </mesh>

        {/* Subterranean server rack array */}
        <instancedMesh ref={racksRef} args={[undefined, undefined, rackPositions.length]} castShadow>
          <boxGeometry args={[0.85, 1.7, 0.9]} />
          <meshStandardMaterial color="#1e293b" metalness={0.65} roughness={0.35} />
        </instancedMesh>

        {/* Status front trim */}
        <mesh position={[0, 0.09, BUILDING_DEPTH / 2 - 0.08]}>
          <boxGeometry args={[BUILDING_WIDTH - 0.3, 0.14, 0.12]} />
          <meshStandardMaterial color={statusHex} />
        </mesh>

        <mesh position={[-BUILDING_WIDTH / 2 + 2.8, 1.15, BUILDING_DEPTH / 2 + 0.06]}>
          <planeGeometry args={[4.8, 0.92]} />
          <meshBasicMaterial map={signTexture} />
        </mesh>
      </DepartmentPicking>
    </group>
  );
}
