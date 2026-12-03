import type {
  DepartmentOperationalStatus,
  HeadquartersDepartmentSummaryDto,
  HeadquartersFloorDto
} from '@ch/contracts';

export const EXECUTIVE_FLOOR_NUMBER = 10;
export const RESERVED_EXPANSION_FLOOR_NUMBER = 9;
export const INFRASTRUCTURE_BASEMENT_FLOOR_NUMBER = 0;

export interface DepartmentTaskStatusInput {
  overdueTasks: number;
  blockedTasks: number;
  inProgressTasks: number;
  inReviewTasks: number;
  backlogTasks: number;
  todoTasks: number;
}

/**
 * Derive human operational department status with strict documented priority:
 * ATTENTION_REQUIRED > ACTIVE_WORK > OPEN_WORK > QUIET
 */
export function deriveDepartmentOperationalStatus(
  input: DepartmentTaskStatusInput
): DepartmentOperationalStatus {
  if (input.overdueTasks > 0 || input.blockedTasks > 0) {
    return 'ATTENTION_REQUIRED';
  }
  if (input.inProgressTasks > 0 || input.inReviewTasks > 0) {
    return 'ACTIVE_WORK';
  }
  if (input.backlogTasks > 0 || input.todoTasks > 0) {
    return 'OPEN_WORK';
  }
  return 'QUIET';
}

/**
 * Assemble the architectural building floor stack dynamically from active PostgreSQL departments,
 * preserving official anchors: F10 Executive, F9 Reserved Expansion, active departments across F8..F1+,
 * and Basement B1 Infrastructure.
 */
export function buildHeadquartersFloorStack(
  departments: HeadquartersDepartmentSummaryDto[]
): HeadquartersFloorDto[] {
  const byFloor = new Map<number, HeadquartersDepartmentSummaryDto[]>();
  for (const dept of departments) {
    const existing = byFloor.get(dept.floorNumber) ?? [];
    existing.push(dept);
    byFloor.set(dept.floorNumber, existing);
  }

  for (const list of byFloor.values()) {
    list.sort((a, b) => a.displayOrder - b.displayOrder || a.departmentCode.localeCompare(b.departmentCode));
  }

  const floorNumbers = new Set<number>([
    EXECUTIVE_FLOOR_NUMBER,
    RESERVED_EXPANSION_FLOOR_NUMBER,
    8,
    7,
    6,
    5,
    4,
    3,
    2,
    1,
    INFRASTRUCTURE_BASEMENT_FLOOR_NUMBER
  ]);
  for (const fn of byFloor.keys()) {
    floorNumbers.add(fn);
  }

  const sortedFloors = Array.from(floorNumbers).sort((a, b) => b - a);
  const stack: HeadquartersFloorDto[] = [];

  for (const floorNumber of sortedFloors) {
    if (floorNumber === EXECUTIVE_FLOOR_NUMBER) {
      stack.push({
        floorNumber,
        floorLabel: 'F10',
        kind: 'EXECUTIVE',
        title: 'Executive Management',
        subtitle: 'Company Owner, AI Executive Directors (Configuration) & Supervision',
        departments: []
      });
      continue;
    }

    if (floorNumber === INFRASTRUCTURE_BASEMENT_FLOOR_NUMBER) {
      stack.push({
        floorNumber,
        floorLabel: 'B1',
        kind: 'INFRASTRUCTURE',
        title: 'Infrastructure Center',
        subtitle: 'API Runtime, PostgreSQL 18 + pgvector, Valkey 9 & Object Storage',
        departments: []
      });
      continue;
    }

    const floorDepartments = byFloor.get(floorNumber) ?? [];
    if (floorNumber === RESERVED_EXPANSION_FLOOR_NUMBER && floorDepartments.length === 0) {
      stack.push({
        floorNumber,
        floorLabel: 'F9',
        kind: 'RESERVED',
        title: 'Reserved Expansion Floor',
        subtitle: 'Future corporate expansion · Available space · No active department',
        departments: []
      });
      continue;
    }

    const floorLabel = `F${floorNumber}`;
    if (floorDepartments.length === 0) {
      stack.push({
        floorNumber,
        floorLabel,
        kind: 'RESERVED',
        title: `Floor ${floorNumber} — Unassigned`,
        subtitle: 'No active departments currently assigned to this floor',
        departments: []
      });
      continue;
    }

    stack.push({
      floorNumber,
      floorLabel,
      kind: 'DEPARTMENT',
      title:
        floorDepartments.length === 1
          ? floorDepartments[0]!.departmentName
          : `${floorDepartments.length} Departments`,
      subtitle: floorDepartments.map((d) => d.departmentCode).join(' · '),
      departments: floorDepartments
    });
  }

  return stack;
}
