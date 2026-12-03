import type { HeadquartersOverviewDto } from '@ch/contracts';
import type { CutawayMode } from '../types/headquarters.types.js';
import { FloorLayer } from './FloorLayer.js';

export function FloorStack({
  overview,
  selectedFloorNumber,
  selectedDepartmentId,
  cutawayMode,
  isDark,
  onSelectFloor,
  onSelectDepartment
}: {
  overview: HeadquartersOverviewDto;
  selectedFloorNumber: number | null;
  selectedDepartmentId: string | null;
  cutawayMode: CutawayMode;
  isDark: boolean;
  onSelectFloor: (floorNumber: number) => void;
  onSelectDepartment: (departmentId: string, floorNumber: number) => void;
}) {
  return (
    <group name="headquarters-floor-stack">
      {overview.floors.map((floor) => (
        <FloorLayer
          key={floor.floorNumber}
          floor={floor}
          executiveZone={overview.executiveZone}
          infrastructure={overview.infrastructure}
          selectedFloorNumber={selectedFloorNumber}
          selectedDepartmentId={selectedDepartmentId}
          cutawayMode={cutawayMode}
          isDark={isDark}
          onSelectFloor={onSelectFloor}
          onSelectDepartment={onSelectDepartment}
        />
      ))}
    </group>
  );
}
