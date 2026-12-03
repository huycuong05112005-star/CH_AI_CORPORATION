import { randomUUID } from 'node:crypto';
import { hostname } from 'node:os';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { DatabasePool } from '@ch/database';
import { EnvService } from '../../../bootstrap/env.service.js';
import { DATABASE_POOL } from '../../../infrastructure/database/database.module.js';
import { ValkeyService } from '../../../infrastructure/valkey/valkey.service.js';
import {
  classifyRelayError,
  computeRetryBackoffMs,
  sanitizeRelayErrorMessage
} from '../domain/outbox-rules.js';

export interface ClaimedOutboxRow {
  id: string;
  organization_id: string;
  organization_sequence: string | number;
  occurred_at: Date;
  attempts: number;
}

export interface RelayBatchResult {
  claimedCount: number;
  publishedCount: number;
  failedCount: number;
  deadLetteredCount: number;
}

@Injectable()
export class OutboxRelayService {
  private readonly logger = new Logger(OutboxRelayService.name);
  private readonly defaultWorkerId = `relay-${hostname()}-${process.pid}-${randomUUID().slice(0, 8)}`;

  constructor(
    @Inject(DATABASE_POOL) private readonly pool: DatabasePool,
    private readonly valkeyService: ValkeyService,
    private readonly envService: EnvService
  ) {}

  getDefaultWorkerId(): string {
    return this.defaultWorkerId;
  }

  /**
   * Claims a bounded batch of pending or lease-expired outbox rows via PostgreSQL
   * FOR UPDATE SKIP LOCKED and commits the lease ownership immediately before I/O.
   */
  async claimPendingBatch(options?: {
    batchSize?: number;
    leaseSeconds?: number;
    workerId?: string;
  }): Promise<ClaimedOutboxRow[]> {
    const batchSize = options?.batchSize ?? this.envService.env.OUTBOX_RELAY_BATCH_SIZE;
    const leaseSeconds = options?.leaseSeconds ?? this.envService.env.OUTBOX_RELAY_LEASE_SECONDS;
    const workerId = options?.workerId ?? this.defaultWorkerId;

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const res = await client.query<ClaimedOutboxRow>(
        `WITH cte AS (
           SELECT id
           FROM outbox_events
           WHERE published_at IS NULL
             AND dead_lettered_at IS NULL
             AND available_at <= now()
             AND (lease_expires_at IS NULL OR lease_expires_at <= now())
           ORDER BY organization_sequence ASC, occurred_at ASC
           LIMIT $1
           FOR UPDATE SKIP LOCKED
         )
         UPDATE outbox_events o
         SET locked_by = $2,
             lease_expires_at = now() + ($3 * interval '1 second'),
             attempts = o.attempts + 1
         FROM cte
         WHERE o.id = cte.id
         RETURNING o.id, o.organization_id, o.organization_sequence, o.occurred_at, o.attempts`,
        [batchSize, workerId, leaseSeconds]
      );
      await client.query('COMMIT');
      return res.rows;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw err;
    } finally {
      client.release();
    }
  }

  async markPublished(eventId: string, workerId: string): Promise<void> {
    await this.pool.query(
      `UPDATE outbox_events
       SET published_at = now(),
           locked_by = NULL,
           lease_expires_at = NULL,
           last_error = NULL
       WHERE id = $1
         AND published_at IS NULL
         AND (locked_by = $2 OR locked_by IS NULL)`,
      [eventId, workerId]
    );
  }

  async markFailedAttempt(
    row: ClaimedOutboxRow,
    error: unknown,
    options?: { maxAttempts?: number; retryDelayMs?: number }
  ): Promise<{ deadLettered: boolean }> {
    const maxAttempts = options?.maxAttempts ?? this.envService.env.OUTBOX_RELAY_MAX_ATTEMPTS;
    const sanitized = sanitizeRelayErrorMessage(error);
    const errorClass = classifyRelayError(error);
    const deadLettered = row.attempts >= maxAttempts;

    if (deadLettered) {
      await this.pool.query(
        `UPDATE outbox_events
         SET dead_lettered_at = now(),
             locked_by = NULL,
             lease_expires_at = NULL,
             last_error = $2
         WHERE id = $1 AND published_at IS NULL`,
        [row.id, `[${errorClass}] ${sanitized}`]
      );
      this.logger.error(
        `Outbox event dead-lettered after ${row.attempts} attempts (eventId=${row.id}, class=${errorClass})`
      );
      return { deadLettered: true };
    }

    const delayMs = options?.retryDelayMs ?? computeRetryBackoffMs(row.attempts);
    await this.pool.query(
      `UPDATE outbox_events
       SET available_at = now() + ($3 * interval '1 millisecond'),
           locked_by = NULL,
           lease_expires_at = NULL,
           last_error = $2
       WHERE id = $1 AND published_at IS NULL`,
      [row.id, `[${errorClass}] ${sanitized}`, delayMs]
    );
    return { deadLettered: false };
  }

  /**
   * Executes one full claim -> Valkey Pub/Sub wakeup -> mark published cycle.
   * Supports injecting a custom publisher or stopping mid-cycle in reliability tests.
   */
  async processBatchOnce(options?: {
    batchSize?: number;
    leaseSeconds?: number;
    maxAttempts?: number;
    retryDelayMs?: number;
    workerId?: string;
    publisherFn?: (organizationId: string, sequence: number, row: ClaimedOutboxRow) => Promise<void>;
    skipMarkPublished?: boolean;
  }): Promise<RelayBatchResult> {
    const workerId = options?.workerId ?? this.defaultWorkerId;
    const claimed = await this.claimPendingBatch({
      batchSize: options?.batchSize,
      leaseSeconds: options?.leaseSeconds,
      workerId
    });

    if (claimed.length === 0) {
      return {
        claimedCount: 0,
        publishedCount: 0,
        failedCount: 0,
        deadLetteredCount: 0
      };
    }

    let publishedCount = 0;
    let failedCount = 0;
    let deadLetteredCount = 0;

    for (const row of claimed) {
      const seq = Number(row.organization_sequence);
      try {
        if (options?.publisherFn) {
          await options.publisherFn(row.organization_id, seq, row);
        } else {
          await this.valkeyService.publishOrgWakeup(row.organization_id, seq);
        }

        if (!options?.skipMarkPublished) {
          await this.markPublished(row.id, workerId);
          publishedCount += 1;
        }
      } catch (err) {
        const outcome = await this.markFailedAttempt(row, err, {
          maxAttempts: options?.maxAttempts,
          retryDelayMs: options?.retryDelayMs
        });
        failedCount += 1;
        if (outcome.deadLettered) {
          deadLetteredCount += 1;
        }
      }
    }

    return {
      claimedCount: claimed.length,
      publishedCount,
      failedCount,
      deadLetteredCount
    };
  }

  /**
   * Safely removes only delivered outbox events older than the retention window
   * without touching unpublished, dead-lettered, or leased events.
   */
  async purgeExpiredPublishedEvents(retentionHours?: number, batchLimit = 1000): Promise<number> {
    const hours = retentionHours ?? this.envService.env.OUTBOX_RETENTION_HOURS;
    const res = await this.pool.query<{ id: string }>(
      `WITH doomed AS (
         SELECT id
         FROM outbox_events
         WHERE published_at IS NOT NULL
           AND dead_lettered_at IS NULL
           AND locked_by IS NULL
           AND lease_expires_at IS NULL
           AND published_at < now() - ($1 * interval '1 hour')
         ORDER BY published_at ASC
         LIMIT $2
       )
       DELETE FROM outbox_events o
       USING doomed
       WHERE o.id = doomed.id
       RETURNING o.id`,
      [hours, batchLimit]
    );
    return res.rowCount ?? res.rows.length;
  }
}
