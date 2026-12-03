import type { HeadquartersDepartmentSummaryDto } from '@ch/contracts';
import { useMemo, useState } from 'react';
import { getOrCreateSignTexture } from '../utils/canvasTextures.js';
import { getDepartmentAccentColor, getOperationalStatusMeta } from '../utils/floorColors.js';
import { BUILDING_DEPTH, SLAB_THICKNESS } from '../utils/floorConstants.js';
import { DepartmentPicking } from './DepartmentPicking.js';
import { OfficeInterior } from './OfficeInterior.js';

export function DepartmentRoom({
  department,
  suiteWidth,
  centerX,
  selected,
  dimmed,
  isDark,
  onSelect
}: {
  department: HeadquartersDepartmentSummaryDto;
  suiteWidth: number;
  centerX: number;
  selected: boolean;
  dimmed: boolean;
  isDark: boolean;
  onSelect: (departmentId: string, floorNumber: number) => void;
}) {
  const [hovered, setHovered] = useState(false);

  const accentHex = useMemo(
    () => getDepartmentAccentColor(department.departmentCode, department.floorNumber),
    [department.departmentCode, department.floorNumber]
  );

  const statusMeta = useMemo(
    () => getOperationalStatusMeta(department.operationalStatus),
    [department.operationalStatus]
  );

  const signTexture = useMemo(
    () =>
      getOrCreateSignTexture({
        cacheKey: `dept-${department.departmentId}-${department.operationalStatus}-${department.projectCount}-${department.openTasks}-${department.configuredWorkforceCount}-${isDark ? 'd' : 'l'}`,
        badge: `F${department.floorNumber} · ${department.departmentCode} · ${statusMeta.shortLabel}`,
        title: department.departmentName,
        subtitle: `${department.projectCount} Proj · ${department.openTasks} Open · ${department.configuredWorkforceCount} AI Config`,
        accentHex: statusMeta.hexColor,
        isDark
      }),
    [
      department.departmentId,
      department.departmentCode,
      department.departmentName,
      department.floorNumber,
      department.operationalStatus,
      department.projectCount,
      department.openTasks,
      department.configuredWorkforceCount,
      statusMeta.shortLabel,
      statusMeta.hexColor,
      isDark
    ]
  );

  const suiteDepth = BUILDING_DEPTH - 0.6;
  const workstationCount = Math.max(
    3,
    Math.min(8, department.humanMemberCount + department.totalWorkforceCount)
  );

  return (
    <group position={[centerX, SLAB_THICKNESS / 2, 0]} name={`dept-room-${department.departmentCode}`}>
      <DepartmentPicking
        onSelect={() => onSelect(department.departmentId, department.floorNumber)}
        onHoverChange={setHovered}
      >
        {/* Clickable suite deck plate */}
        <mesh position={[0, 0.03, 0.4]} receiveShadow>
          <boxGeometry args={[suiteWidth - 0.25, 0.06, suiteDepth - 0.4]} />
          <meshStandardMaterial
            color={
              selected
                ? isDark
                  ? '#1e3a8a'
                  : '#dbeafe'
                : hovered
                  ? isDark
                    ? '#1e293b'
                    : '#f1f5f9'
                  : isDark
                    ? '#111827'
                    : '#f8fafc'
            }
            transparent={dimmed}
            opacity={dimmed ? 0.35 : 1}
            roughness={0.75}
          />
        </mesh>

        {/* Front cutaway architectural status trim bar */}
        <mesh position={[0, 0.08, BUILDING_DEPTH / 2 - 0.08]}>
          <boxGeometry args={[suiteWidth - 0.3, 0.14, 0.12]} />
          <meshStandardMaterial
            color={selected ? '#2563eb' : hovered ? '#3b82f6' : statusMeta.hexColor}
            emissive={selected || hovered ? accentHex : '#000000'}
            emissiveIntensity={selected ? 0.35 : hovered ? 0.2 : 0}
            roughness={0.35}
          />
        </mesh>

        {/* Crisp readable architectural fascia signage on right-front facade */}
        <mesh position={[-suiteWidth / 2 + 2.55, 1.15, BUILDING_DEPTH / 2 + 0.06]}>
          <planeGeometry args={[4.4, 0.92]} />
          <meshBasicMaterial map={signTexture} />
        </mesh>

        {/* Department accent rear acoustic feature wall */}
        <mesh position={[0, 1.05, -BUILDING_DEPTH / 2 + 2.55]}>
          <boxGeometry args={[suiteWidth - 4.2, 1.9, 0.08]} />
          <meshStandardMaterial
            color={accentHex}
            transparent
            opacity={dimmed ? 0.2 : 0.72}
            roughness={0.6}
          />
        </mesh>

        {/* Office interior workstations & conference room */}
        <OfficeInterior
          suiteWidth={suiteWidth - 0.4}
          suiteDepth={suiteDepth}
          accentHex={accentHex}
          isDark={isDark}
          workstationCount={workstationCount}
        />
      </DepartmentPicking>
    </group>
  );
}
