import type { SseWakeupPayloadDto } from '@ch/contracts';
import type { QueryClient } from '@tanstack/react-query';

/**
 * Centralized event-to-TanStack-Query invalidation map.
 * Both Enterprise Workspace and Virtual Headquarters share the exact same query keys,
 * ensuring synchronized updates without copying backend records into Zustand.
 */
export function invalidateQueriesForEvent(
  queryClient: QueryClient,
  ev: Pick<
    SseWakeupPayloadDto,
    'eventType' | 'aggregateType' | 'aggregateId' | 'departmentId' | 'projectId'
  >
): void {
  const keysToInvalidate: Array<readonly unknown[]> = [];

  switch (ev.eventType) {
    case 'ORGANIZATION_UPDATED':
      keysToInvalidate.push(
        ['organization'],
        ['dashboard-overview'],
        ['headquarters'],
        ['departments']
      );
      break;

    case 'DEPARTMENT_CREATED':
    case 'DEPARTMENT_UPDATED':
    case 'DEPARTMENT_DEACTIVATED':
      keysToInvalidate.push(
        ['departments'],
        ['department', ev.aggregateId],
        ['dashboard-overview'],
        ['headquarters'],
        ['activity-feed']
      );
      break;

    case 'PROJECT_CREATED':
    case 'PROJECT_UPDATED':
    case 'PROJECT_ARCHIVED':
    case 'PROJECT_MEMBER_ADDED':
    case 'PROJECT_MEMBER_REMOVED':
      keysToInvalidate.push(
        ['projects'],
        ['project', ev.projectId ?? ev.aggregateId],
        ...(ev.departmentId ? [['department', ev.departmentId]] : []),
        ['departments'],
        ['dashboard-overview'],
        ['headquarters'],
        ['activity-feed']
      );
      break;

    case 'TASK_CREATED':
    case 'TASK_UPDATED':
    case 'TASK_ASSIGNED':
    case 'TASK_STATUS_CHANGED':
    case 'TASK_COMPLETED':
    case 'TASK_REOPENED':
    case 'TASK_COMMENT_ADDED':
      keysToInvalidate.push(
        ['tasks'],
        ['task', ev.aggregateId],
        ...(ev.projectId ? [['project', ev.projectId]] : []),
        ...(ev.departmentId ? [['department', ev.departmentId]] : []),
        ['dashboard-overview'],
        ['headquarters'],
        ['activity-feed']
      );
      break;

    case 'FILE_ATTACHED':
    case 'FILE_REMOVED':
      keysToInvalidate.push(
        ...(ev.projectId ? [['project', ev.projectId]] : []),
        ['task'],
        ['activity-feed']
      );
      break;

    case 'NOTIFICATION_CREATED':
    case 'NOTIFICATION_READ':
      keysToInvalidate.push(['notifications']);
      break;

    case 'AGENT_CONFIGURATION_UPDATED':
      keysToInvalidate.push(
        ['agents'],
        ['agent', ev.aggregateId],
        ['departments'],
        ...(ev.departmentId ? [['department', ev.departmentId]] : []),
        ['headquarters']
      );
      break;
  }

  for (const queryKey of keysToInvalidate) {
    void queryClient.invalidateQueries({ queryKey });
  }
}

export function invalidateAllWorkspaceAndHqQueries(queryClient: QueryClient): void {
  const roots: Array<readonly unknown[]> = [
    ['organization'],
    ['departments'],
    ['department'],
    ['projects'],
    ['project'],
    ['tasks'],
    ['task'],
    ['agents'],
    ['agent'],
    ['notifications'],
    ['activity-feed'],
    ['dashboard-overview'],
    ['headquarters']
  ];
  for (const queryKey of roots) {
    void queryClient.invalidateQueries({ queryKey });
  }
}
