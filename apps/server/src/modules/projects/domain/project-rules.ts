import type { ProjectMemberRole, ProjectStatus, ProjectTaskStatsDto } from '@ch/contracts';

/**
 * Progress calculation rule:
 * Percentage of non-cancelled project tasks that have reached DONE.
 * Returns 0 when a project has no non-cancelled tasks yet (never fabricated).
 */
export function calculateProjectProgressPercent(
  doneTasks: number,
  nonCancelledTasks: number
): number {
  if (nonCancelledTasks <= 0) {
    return 0;
  }
  return Math.min(100, Math.max(0, Math.round((doneTasks / nonCancelledTasks) * 100)));
}

export function buildProjectTaskStats(counts: {
  totalTasks: number;
  cancelledTasks: number;
  doneTasks: number;
  inProgressTasks: number;
  blockedTasks: number;
  overdueTasks: number;
}): ProjectTaskStatsDto {
  const nonCancelledTasks = Math.max(0, counts.totalTasks - counts.cancelledTasks);
  const openTasks = Math.max(0, nonCancelledTasks - counts.doneTasks);

  return {
    totalTasks: counts.totalTasks,
    nonCancelledTasks,
    completedTasks: counts.doneTasks,
    openTasks,
    inProgressTasks: counts.inProgressTasks,
    blockedTasks: counts.blockedTasks,
    overdueTasks: counts.overdueTasks,
    progressPercent: calculateProjectProgressPercent(counts.doneTasks, nonCancelledTasks)
  };
}

const PROJECT_STATUS_TRANSITIONS: Record<ProjectStatus, ProjectStatus[]> = {
  DRAFT: ['DRAFT', 'ACTIVE', 'ON_HOLD', 'ARCHIVED'],
  ACTIVE: ['ACTIVE', 'ON_HOLD', 'COMPLETED', 'ARCHIVED'],
  ON_HOLD: ['ON_HOLD', 'ACTIVE', 'COMPLETED', 'ARCHIVED'],
  COMPLETED: ['COMPLETED', 'ACTIVE', 'ARCHIVED'],
  ARCHIVED: ['ARCHIVED']
};

export function isAllowedProjectStatusTransition(
  from: ProjectStatus,
  to: ProjectStatus
): boolean {
  return PROJECT_STATUS_TRANSITIONS[from].includes(to);
}

export function canManageProjectMembers(role: ProjectMemberRole): boolean {
  return role === 'PROJECT_OWNER' || role === 'PROJECT_MANAGER';
}

export function canContributeToProject(role: ProjectMemberRole): boolean {
  return role === 'PROJECT_OWNER' || role === 'PROJECT_MANAGER' || role === 'CONTRIBUTOR';
}
