import type {
  HeadquartersExecutiveZoneDto,
  HeadquartersFloorDto,
  HeadquartersInfrastructureSummaryDto
} from '@ch/contracts';
import type { CutawayMode } from '../types/headquarters.types.js';
import {
  BUILDING_DEPTH,
  BUILDING_WIDTH,
  SLAB_THICKNESS,
  getFloorWorldY
} from '../utils/floorConstants.js';
import { DepartmentRoom } from './DepartmentRoom.js';
import { ExecutiveFloor } from './ExecutiveFloor.js';
import { InfrastructureBasement } from './InfrastructureBasement.js';
import { ReservedFloor } from './ReservedFloor.js';

export function FloorLayer({
  floor,
  executiveZone,
  infrastructure,
  selectedFloorNumber,
  selectedDepartmentId,
  cutawayMode,
  isDark,
  onSelectFloor,
  onSelectDepartment
}: {
  floor: HeadquartersFloorDto;
  executiveZone: HeadquartersExecutiveZoneDto;
  infrastructure: HeadquartersInfrastructureSummaryDto;
  selectedFloorNumber: number | null;
  selectedDepartmentId: string | null;
  cutawayMode: CutawayMode;
  isDark: boolean;
  onSelectFloor: (floorNumber: number) => void;
  onSelectDepartment: (departmentId: string, floorNumber: number) => void;
}) {
  const isFloorSelected =
    selectedFloorNumber === floor.floorNumber ||
    floor.departments.some((d) => d.departmentId === selectedDepartmentId);

  if (cutawayMode === 'ISOLATE_FLOOR' && selectedFloorNumber !== null && !isFloorSelected) {
    return null;
  }

  const dimmed =
    cutawayMode === 'EMPHASIZE_FLOOR' && selectedFloorNumber !== null && !isFloorSelected;

  const worldY = getFloorWorldY(floor.floorNumber);
  const deptCount = floor.departments.length;
  const totalSuiteSpan = BUILDING_WIDTH - 0.6;

  return (
    <group position={[0, worldY, 0]} name={`floor-layer-${floor.floorLabel}`}>
      {/* Structural concrete/steel floor slab */}
      <mesh position={[0, 0, 0]} castShadow receiveShadow>
        <boxGeometry args={[BUILDING_WIDTH, SLAB_THICKNESS, BUILDING_DEPTH]} />
        <meshStandardMaterial
          color={
            isFloorSelected
              ? isDark
                ? '#1d4ed8'
                : '#93c5fd'
              : isDark
                ? '#1e293b'
                : '#94a3b8'
          }
          transparent={dimmed}
          opacity={dimmed ? 0.3 : 1}
          metalness={0.35}
          roughness={0.6}
        />
      </mesh>

      {floor.kind === 'EXECUTIVE' && (
        <ExecutiveFloor
          zone={executiveZone}
          selected={isFloorSelected}
          dimmed={dimmed}
          isDark={isDark}
          onSelect={() => onSelectFloor(floor.floorNumber)}
        />
      )}

      {floor.kind === 'INFRASTRUCTURE' && (
        <InfrastructureBasement
          infrastructure={infrastructure}
          selected={isFloorSelected}
          dimmed={dimmed}
          isDark={isDark}
          onSelect={() => onSelectFloor(floor.floorNumber)}
        />
      )}

      {floor.kind === 'RESERVED' && (
        <ReservedFloor
          floorNumber={floor.floorNumber}
          floorLabel={floor.floorLabel}
          title={floor.title}
          selected={isFloorSelected}
          dimmed={dimmed}
          isDark={isDark}
          onSelect={() => onSelectFloor(floor.floorNumber)}
        />
      )}

      {floor.kind === 'DEPARTMENT' &&
        floor.departments.map((dept, index) => {
          const suiteWidth = totalSuiteSpan / deptCount;
          const centerX = -totalSuiteSpan / 2 + suiteWidth * (index + 0.5);
          return (
            <DepartmentRoom
              key={dept.departmentId}
              department={dept}
              suiteWidth={suiteWidth}
              centerX={centerX}
              selected={selectedDepartmentId === dept.departmentId}
              dimmed={dimmed}
              isDark={isDark}
              onSelect={onSelectDepartment}
            />
          );
        })}
    </group>
  );
}
