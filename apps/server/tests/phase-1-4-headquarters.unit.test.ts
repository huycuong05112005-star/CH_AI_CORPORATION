import type { HeadquartersDepartmentSummaryDto } from '@ch/contracts';
import { describe, expect, it } from 'vitest';
import {
  EXECUTIVE_FLOOR_NUMBER,
  INFRASTRUCTURE_BASEMENT_FLOOR_NUMBER,
  RESERVED_EXPANSION_FLOOR_NUMBER,
  buildHeadquartersFloorStack,
  deriveDepartmentOperationalStatus
} from '../src/modules/headquarters/domain/headquarters-rules.js';

function makeDept(
  overrides: Partial<HeadquartersDepartmentSummaryDto>
): HeadquartersDepartmentSummaryDto {
  return {
    departmentId: '00000000-0000-7000-8000-000000000001',
    departmentCode: 'DEPT-IT',
    departmentName: 'Software & IT',
    description: null,
    floorNumber: 6,
    displayOrder: 3,
    isActive: true,
    managerUserId: null,
    managerName: null,
    projectCount: 0,
    activeProjectCount: 0,
    totalTasks: 0,
    openTasks: 0,
    backlogTasks: 0,
    todoTasks: 0,
    inProgressTasks: 0,
    inReviewTasks: 0,
    blockedTasks: 0,
    overdueTasks: 0,
    completedTasks: 0,
    humanMemberCount: 0,
    totalWorkforceCount: 0,
    configuredWorkforceCount: 0,
    draftWorkforceCount: 0,
    disabledWorkforceCount: 0,
    operationalStatus: 'QUIET',
    ...overrides
  };
}

describe('Phase 1.4 Headquarters Domain & Floor Mapping Unit Tests', () => {
  it('derives department operational status with strict priority order ATTENTION_REQUIRED > ACTIVE_WORK > OPEN_WORK > QUIET', () => {
    // ATTENTION_REQUIRED overrides ACTIVE_WORK and OPEN_WORK
    expect(
      deriveDepartmentOperationalStatus({
        overdueTasks: 1,
        blockedTasks: 0,
        inProgressTasks: 3,
        inReviewTasks: 1,
        backlogTasks: 2,
        todoTasks: 2
      })
    ).toBe('ATTENTION_REQUIRED');

    expect(
      deriveDepartmentOperationalStatus({
        overdueTasks: 0,
        blockedTasks: 1,
        inProgressTasks: 2,
        inReviewTasks: 0,
        backlogTasks: 0,
        todoTasks: 1
      })
    ).toBe('ATTENTION_REQUIRED');

    // ACTIVE_WORK overrides OPEN_WORK when no overdue or blocked tasks
    expect(
      deriveDepartmentOperationalStatus({
        overdueTasks: 0,
        blockedTasks: 0,
        inProgressTasks: 1,
        inReviewTasks: 0,
        backlogTasks: 4,
        todoTasks: 3
      })
    ).toBe('ACTIVE_WORK');

    expect(
      deriveDepartmentOperationalStatus({
        overdueTasks: 0,
        blockedTasks: 0,
        inProgressTasks: 0,
        inReviewTasks: 2,
        backlogTasks: 0,
        todoTasks: 1
      })
    ).toBe('ACTIVE_WORK');

    // OPEN_WORK when backlog/todo exist with no active or attention conditions
    expect(
      deriveDepartmentOperationalStatus({
        overdueTasks: 0,
        blockedTasks: 0,
        inProgressTasks: 0,
        inReviewTasks: 0,
        backlogTasks: 0,
        todoTasks: 2
      })
    ).toBe('OPEN_WORK');

    // QUIET when zero open/overdue work
    expect(
      deriveDepartmentOperationalStatus({
        overdueTasks: 0,
        blockedTasks: 0,
        inProgressTasks: 0,
        inReviewTasks: 0,
        backlogTasks: 0,
        todoTasks: 0
      })
    ).toBe('QUIET');
  });

  it('builds dynamic building floor stack with F10 Executive, F9 Reserved, dynamic F1-F8+ rooms, and B1 Infrastructure', () => {
    const stack = buildHeadquartersFloorStack([
      makeDept({ departmentCode: 'DEPT-CREATIVE', departmentName: 'Creative & Media', floorNumber: 8 }),
      makeDept({ departmentCode: 'DEPT-MARKETING', departmentName: 'Marketing', floorNumber: 7 }),
      makeDept({ departmentCode: 'DEPT-CUSTOM', departmentName: 'Robotics Lab', floorNumber: 11, displayOrder: 9 })
    ]);

    expect(stack[0]!.floorNumber).toBe(11);
    expect(stack[0]!.kind).toBe('DEPARTMENT');
    expect(stack[0]!.departments[0]!.departmentCode).toBe('DEPT-CUSTOM');

    const execFloor = stack.find((f) => f.floorNumber === EXECUTIVE_FLOOR_NUMBER);
    expect(execFloor?.kind).toBe('EXECUTIVE');
    expect(execFloor?.floorLabel).toBe('F10');

    const f9 = stack.find((f) => f.floorNumber === RESERVED_EXPANSION_FLOOR_NUMBER);
    expect(f9?.kind).toBe('RESERVED');
    expect(f9?.departments).toHaveLength(0);

    const b1 = stack.find((f) => f.floorNumber === INFRASTRUCTURE_BASEMENT_FLOOR_NUMBER);
    expect(b1?.kind).toBe('INFRASTRUCTURE');
    expect(b1?.floorLabel).toBe('B1');
  });
});
