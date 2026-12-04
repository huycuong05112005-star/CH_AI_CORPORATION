import { z } from 'zod';

export const domainEventTypeSchema = z.enum([
  'ORGANIZATION_UPDATED',
  'DEPARTMENT_CREATED',
  'DEPARTMENT_UPDATED',
  'DEPARTMENT_DEACTIVATED',
  'PROJECT_CREATED',
  'PROJECT_UPDATED',
  'PROJECT_ARCHIVED',
  'PROJECT_MEMBER_ADDED',
  'PROJECT_MEMBER_REMOVED',
  'TASK_CREATED',
  'TASK_UPDATED',
  'TASK_ASSIGNED',
  'TASK_STATUS_CHANGED',
  'TASK_COMPLETED',
  'TASK_REOPENED',
  'TASK_COMMENT_ADDED',
  'FILE_ATTACHED',
  'FILE_REMOVED',
  'NOTIFICATION_CREATED',
  'NOTIFICATION_READ',
  'AGENT_CONFIGURATION_UPDATED'
]);
export type DomainEventType = z.infer<typeof domainEventTypeSchema>;

export const eventAggregateTypeSchema = z.enum([
  'ORGANIZATION',
  'DEPARTMENT',
  'PROJECT',
  'TASK',
  'FILE',
  'NOTIFICATION',
  'AGENT'
]);
export type EventAggregateType = z.infer<typeof eventAggregateTypeSchema>;

export const eventVisibilityScopeSchema = z.enum([
  'ORGANIZATION',
  'DEPARTMENT',
  'PROJECT',
  'USER'
]);
export type EventVisibilityScope = z.infer<typeof eventVisibilityScopeSchema>;

export const connectionStatusSchema = z.enum([
  'CONNECTED',
  'RECONNECTING',
  'OFFLINE',
  'RESYNCING'
]);
export type ConnectionStatus = z.infer<typeof connectionStatusSchema>;

export const outboxPayloadSchema = z.object({
  eventId: z.string().uuid(),
  eventType: domainEventTypeSchema,
  eventVersion: z.number().int().positive(),
  organizationId: z.string().uuid(),
  organizationSequence: z.number().int().nonnegative(),
  aggregateType: eventAggregateTypeSchema,
  aggregateId: z.string().uuid(),
  aggregateVersion: z.number().int().positive(),
  occurredAt: z.string(),
  departmentId: z.string().uuid().nullable(),
  projectId: z.string().uuid().nullable()
});
export type OutboxPayloadDto = z.infer<typeof outboxPayloadSchema>;

export const realtimeEventDtoSchema = outboxPayloadSchema.extend({
  cursor: z.string(),
  visibilityScope: eventVisibilityScopeSchema
});
export type RealtimeEventDto = z.infer<typeof realtimeEventDtoSchema>;

export const eventsSinceQuerySchema = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50)
});
export type EventsSinceQueryDto = z.infer<typeof eventsSinceQuerySchema>;

export const eventsSinceResponseSchema = z.object({
  events: z.array(realtimeEventDtoSchema),
  nextCursor: z.string().nullable(),
  hasMore: z.boolean(),
  highWatermark: z.number().int().nonnegative(),
  serverTimestamp: z.string()
});
export type EventsSinceResponseDto = z.infer<typeof eventsSinceResponseSchema>;

export const sseWakeupPayloadSchema = z.object({
  eventType: domainEventTypeSchema,
  aggregateType: eventAggregateTypeSchema,
  aggregateId: z.string().uuid(),
  aggregateVersion: z.number().int().positive(),
  organizationSequence: z.number().int().nonnegative(),
  departmentId: z.string().uuid().nullable(),
  projectId: z.string().uuid().nullable(),
  occurredAt: z.string(),
  cursor: z.string()
});
export type SseWakeupPayloadDto = z.infer<typeof sseWakeupPayloadSchema>;

export const outboxOperationalMetricsSchema = z.object({
  pendingCount: z.number().int().nonnegative(),
  publishedCount: z.number().int().nonnegative(),
  failedCount: z.number().int().nonnegative(),
  deadLetteredCount: z.number().int().nonnegative(),
  oldestPendingAgeSeconds: z.number().nonnegative().nullable(),
  averagePublicationLatencyMs: z.number().nonnegative().nullable(),
  workerHealth: z.enum(['healthy', 'degraded', 'stopped']),
  valkeySubscriberStatus: z.enum(['up', 'reconnecting', 'down']),
  activeSseConnections: z.number().int().nonnegative(),
  sseReconnectionsTotal: z.number().int().nonnegative(),
  catchUpRequestsTotal: z.number().int().nonnegative(),
  eventReplayCountTotal: z.number().int().nonnegative(),
  unauthorizedStreamAttemptsTotal: z.number().int().nonnegative(),
  resynchronizationsTotal: z.number().int().nonnegative(),
  highWatermarkSequence: z.number().int().nonnegative(),
  retentionHours: z.number().int().positive()
});
export type OutboxOperationalMetricsDto = z.infer<typeof outboxOperationalMetricsSchema>;
