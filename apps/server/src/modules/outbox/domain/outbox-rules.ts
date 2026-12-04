import {
  outboxPayloadSchema,
  type DomainEventType,
  type EventAggregateType,
  type EventVisibilityScope,
  type OutboxPayloadDto
} from '@ch/contracts';

export const EVENT_SCHEMA_VERSION = 1;

export interface BuildOutboxPayloadParams {
  eventId: string;
  eventType: DomainEventType;
  organizationId: string;
  organizationSequence: number;
  aggregateType: EventAggregateType;
  aggregateId: string;
  aggregateVersion: number;
  occurredAt: Date;
  departmentId?: string | null;
  projectId?: string | null;
}

/**
 * Constructs and Zod-validates a minimal, non-leaky outbox payload.
 * Never carries credentials, tokens, file bytes, or sensitive document text.
 */
export function buildCompactOutboxPayload(params: BuildOutboxPayloadParams): OutboxPayloadDto {
  return outboxPayloadSchema.parse({
    eventId: params.eventId,
    eventType: params.eventType,
    eventVersion: EVENT_SCHEMA_VERSION,
    organizationId: params.organizationId,
    organizationSequence: params.organizationSequence,
    aggregateType: params.aggregateType,
    aggregateId: params.aggregateId,
    aggregateVersion: params.aggregateVersion,
    occurredAt: params.occurredAt.toISOString(),
    departmentId: params.departmentId ?? null,
    projectId: params.projectId ?? null
  });
}

export function validateVisibilityInvariant(
  scope: EventVisibilityScope,
  params: { departmentId?: string | null; projectId?: string | null; targetUserId?: string | null }
): void {
  if (scope === 'USER' && !params.targetUserId) {
    throw new Error('USER-scoped outbox events require targetUserId');
  }
  if (scope === 'PROJECT' && !params.projectId) {
    throw new Error('PROJECT-scoped outbox events require projectId');
  }
  if (scope === 'DEPARTMENT' && !params.departmentId) {
    throw new Error('DEPARTMENT-scoped outbox events require departmentId');
  }
}

export function computeRetryBackoffMs(attemptCount: number, baseMs = 500, capMs = 60_000): number {
  const safeAttempt = Math.max(1, attemptCount);
  const exponential = baseMs * Math.pow(2, safeAttempt - 1);
  return Math.min(capMs, Math.round(exponential));
}

export function classifyRelayError(error: unknown): 'TRANSIENT_INFRA' | 'SERIALIZATION' | 'UNKNOWN' {
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  if (
    msg.includes('connect') ||
    msg.includes('econnrefused') ||
    msg.includes('timeout') ||
    msg.includes('closed') ||
    msg.includes('valkey') ||
    msg.includes('redis')
  ) {
    return 'TRANSIENT_INFRA';
  }
  if (msg.includes('json') || msg.includes('zod')) {
    return 'SERIALIZATION';
  }
  return 'UNKNOWN';
}

export function sanitizeRelayErrorMessage(error: unknown): string {
  const raw =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : 'Unknown relay error';
  return raw
    .replace(/postgres(?:ql)?:\/\/[^\s]+/gi, '[REDACTED_PG_URL]')
    .replace(/(?:valkey|redis):\/\/[^\s]+/gi, '[REDACTED_VALKEY_URL]')
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]')
    .slice(0, 500);
}
