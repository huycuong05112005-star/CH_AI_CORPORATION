import { useMemo, useState } from 'react';
import { getOrCreateSignTexture } from '../utils/canvasTextures.js';
import { BUILDING_DEPTH, BUILDING_WIDTH, SLAB_THICKNESS } from '../utils/floorConstants.js';
import { DepartmentPicking } from './DepartmentPicking.js';

export function ReservedFloor({
  floorNumber,
  floorLabel,
  title,
  selected,
  dimmed,
  isDark,
  onSelect
}: {
  floorNumber: number;
  floorLabel: string;
  title: string;
  selected: boolean;
  dimmed: boolean;
  isDark: boolean;
  onSelect: () => void;
}) {
  const [hovered, setHovered] = useState(false);

  const signTexture = useMemo(
    () =>
      getOrCreateSignTexture({
        cacheKey: `reserved-${floorNumber}-${isDark ? 'd' : 'l'}`,
        badge: `${floorLabel} · RESERVED`,
        title,
        subtitle: 'Future Expansion · Available Space · Unassigned',
        accentHex: '#64748b',
        isDark
      }),
    [floorNumber, floorLabel, title, isDark]
  );

  return (
    <group position={[0, SLAB_THICKNESS / 2, 0]} name={`floor-${floorLabel}-reserved`}>
      <DepartmentPicking onSelect={onSelect} onHoverChange={setHovered}>
        {/* Clean bare architectural slab indicating unassigned expansion capacity */}
        <mesh position={[0, 0.03, 0.1]} receiveShadow>
          <boxGeometry args={[BUILDING_WIDTH - 0.6, 0.05, BUILDING_DEPTH - 0.8]} />
          <meshStandardMaterial
            color={selected ? '#334155' : hovered ? '#475569' : isDark ? '#0f172a' : '#cbd5e1'}
            transparent
            opacity={dimmed ? 0.25 : 0.65}
            roughness={0.85}
          />
        </mesh>

        {/* Subtle perimeter safety beam */}
        <mesh position={[0, 0.45, BUILDING_DEPTH / 2 - 0.22]}>
          <boxGeometry args={[BUILDING_WIDTH - 1.2, 0.08, 0.08]} />
          <meshStandardMaterial color="#64748b" />
        </mesh>

        {/* Clear Floor 9 Reserved sign */}
        <mesh position={[-BUILDING_WIDTH / 2 + 2.8, 1.15, BUILDING_DEPTH / 2 + 0.06]}>
          <planeGeometry args={[4.5, 0.9]} />
          <meshBasicMaterial map={signTexture} />
        </mesh>
      </DepartmentPicking>
    </group>
  );
}
