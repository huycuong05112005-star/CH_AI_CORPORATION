import type { TaskStatus } from '@ch/contracts';

export const MAX_TASK_HIERARCHY_DEPTH = 5;

const ALLOWED_TASK_TRANSITIONS: Record<TaskStatus, TaskStatus[]> = {
  BACKLOG: ['TODO', 'CANCELLED'],
  TODO: ['IN_PROGRESS', 'CANCELLED'],
  IN_PROGRESS: ['BLOCKED', 'IN_REVIEW', 'DONE', 'CANCELLED'],
  BLOCKED: ['IN_PROGRESS', 'CANCELLED'],
  IN_REVIEW: ['IN_PROGRESS', 'DONE', 'CANCELLED'],
  // Reopening a completed task is strictly restricted to the dedicated reopen operation
  DONE: [],
  CANCELLED: []
};

export function isAllowedTaskTransition(from: TaskStatus, to: TaskStatus): boolean {
  if (from === to) {
    return true;
  }
  return ALLOWED_TASK_TRANSITIONS[from].includes(to);
}

export function getAllowedNextTaskStatuses(current: TaskStatus): TaskStatus[] {
  return [...ALLOWED_TASK_TRANSITIONS[current]];
}

export function canReopenTask(current: TaskStatus): boolean {
  return current === 'DONE';
}
