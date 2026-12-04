import { Inject, Injectable } from '@nestjs/common';
import type {
  DomainEventType,
  EventAggregateType,
  EventVisibilityScope,
  OutboxPayloadDto
} from '@ch/contracts';
import type { AppDatabase } from '@ch/database';
import { outboxEvents } from '@ch/database/schema';
import { and, eq, sql } from 'drizzle-orm';
import { DRIZZLE_DB } from '../../../infrastructure/database/database.module.js';
import {
  EVENT_SCHEMA_VERSION,
  buildCompactOutboxPayload,
  validateVisibilityInvariant
} from '../domain/outbox-rules.js';

export interface RecordOutboxEventInput {
  organizationId: string;
  eventType: DomainEventType;
  aggregateType: EventAggregateType;
  aggregateId: string;
  aggregateVersion?: number;
  actorUserId?: string | null;
  departmentId?: string | null;
  projectId?: string | null;
  visibilityScope: EventVisibilityScope;
  targetUserId?: string | null;
  idempotencyKey?: string | null;
  occurredAt?: Date;
}

export interface RecordedOutboxEvent {
  id: string;
  organizationId: string;
  organizationSequence: number;
  eventType: DomainEventType;
  payload: OutboxPayloadDto;
}

@Injectable()
export class OutboxWriter {
  constructor(@Inject(DRIZZLE_DB) private readonly db: AppDatabase) {}

  /**
   * Allocates a strictly monotonically increasing sequence per organization by taking
   * an exclusive PostgreSQL row lock on organization_event_counters inside the caller's
   * business transaction, guaranteeing commit-order consistency and zero skipped commits.
   */
  async allocateOrganizationSequence(
    executor: AppDatabase,
    organizationId: string
  ): Promise<number> {
    await executor.execute(sql`
      INSERT INTO organization_event_counters (organization_id, last_sequence, updated_at)
      VALUES (${organizationId}, 0, now())
      ON CONFLICT (organization_id) DO NOTHING
    `);

    const result = await executor.execute(sql`
      UPDATE organization_event_counters
      SET last_sequence = last_sequence + 1,
          updated_at = now()
      WHERE organization_id = ${organizationId}
      RETURNING last_sequence
    `);

    const rawSeq = (result.rows[0] as { last_sequence: string | number } | undefined)?.last_sequence;
    const sequence = Number(rawSeq);
    if (!Number.isFinite(sequence) || sequence < 1) {
      throw new Error('Failed to allocate organization event sequence');
    }
    return sequence;
  }

  /**
   * Persists an outbox event atomically inside the active business transaction (`tx`).
   * Callers performing business mutations must always pass their active `tx`.
   */
  async record(
    tx: AppDatabase,
    input: RecordOutboxEventInput
  ): Promise<RecordedOutboxEvent | null> {
    validateVisibilityInvariant(input.visibilityScope, {
      departmentId: input.departmentId,
      projectId: input.projectId,
      targetUserId: input.targetUserId
    });

    if (input.idempotencyKey) {
      const [existing] = await tx
        .select({ id: outboxEvents.id })
        .from(outboxEvents)
        .where(
          and(
            eq(outboxEvents.organizationId, input.organizationId),
            eq(outboxEvents.idempotencyKey, input.idempotencyKey)
          )
        )
        .limit(1);
      if (existing) {
        return null;
      }
    }

    const occurredAt = input.occurredAt ?? new Date();
    const aggregateVersion = input.aggregateVersion ?? 1;

    // Generate PostgreSQL 18 uuidv7() up front so table ID and JSON payload eventId match atomically
    const idResult = await tx.execute(sql`SELECT uuidv7() AS id`);
    const eventId = (idResult.rows[0] as { id: string } | undefined)?.id;
    if (!eventId) {
      throw new Error('PostgreSQL failed to generate uuidv7() outbox event ID');
    }

    const organizationSequence = await this.allocateOrganizationSequence(tx, input.organizationId);

    const payload = buildCompactOutboxPayload({
      eventId,
      eventType: input.eventType,
      organizationId: input.organizationId,
      organizationSequence,
      aggregateType: input.aggregateType,
      aggregateId: input.aggregateId,
      aggregateVersion,
      occurredAt,
      departmentId: input.departmentId,
      projectId: input.projectId
    });

    await tx.insert(outboxEvents).values({
      id: eventId,
      organizationId: input.organizationId,
      organizationSequence,
      eventType: input.eventType,
      eventSchemaVersion: EVENT_SCHEMA_VERSION,
      aggregateType: input.aggregateType,
      aggregateId: input.aggregateId,
      aggregateVersion,
      actorUserId: input.actorUserId ?? null,
      departmentId: input.departmentId ?? null,
      projectId: input.projectId ?? null,
      visibilityScope: input.visibilityScope,
      targetUserId: input.targetUserId ?? null,
      payload,
      idempotencyKey: input.idempotencyKey ?? null,
      occurredAt,
      availableAt: occurredAt
    });

    return {
      id: eventId,
      organizationId: input.organizationId,
      organizationSequence,
      eventType: input.eventType,
      payload
    };
  }
}
