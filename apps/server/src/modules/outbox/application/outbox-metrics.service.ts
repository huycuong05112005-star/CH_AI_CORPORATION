import { Inject, Injectable } from '@nestjs/common';
import type { OutboxOperationalMetricsDto } from '@ch/contracts';
import type { DatabasePool } from '@ch/database';
import { EnvService } from '../../../bootstrap/env.service.js';
import { DATABASE_POOL } from '../../../infrastructure/database/database.module.js';
import {
  ValkeyService,
  type ValkeySubscriberState
} from '../../../infrastructure/valkey/valkey.service.js';

interface OutboxStatsRow {
  pending_count: number;
  published_count: number;
  failed_count: number;
  dead_lettered_count: number;
  oldest_pending_age_seconds: number | null;
  avg_publish_latency_ms: number | null;
}

@Injectable()
export class OutboxMetricsService {
  private valkeySubscriberStatus: ValkeySubscriberState = 'down';
  private activeSseConnections = 0;
  private sseReconnectionsTotal = 0;
  private catchUpRequestsTotal = 0;
  private eventReplayCountTotal = 0;
  private unauthorizedStreamAttemptsTotal = 0;
  private resynchronizationsTotal = 0;

  constructor(
    @Inject(DATABASE_POOL) private readonly pool: DatabasePool,
    private readonly valkeyService: ValkeyService,
    private readonly envService: EnvService
  ) {}

  setValkeySubscriberStatus(status: ValkeySubscriberState): void {
    this.valkeySubscriberStatus = status;
  }

  getValkeySubscriberStatus(): ValkeySubscriberState {
    return this.valkeySubscriberStatus;
  }

  incrementActiveConnections(): void {
    this.activeSseConnections += 1;
  }

  decrementActiveConnections(): void {
    this.activeSseConnections = Math.max(0, this.activeSseConnections - 1);
  }

  recordSseReconnection(): void {
    this.sseReconnectionsTotal += 1;
  }

  recordCatchUpRequest(replayedEventsCount: number): void {
    this.catchUpRequestsTotal += 1;
    this.eventReplayCountTotal += replayedEventsCount;
  }

  recordUnauthorizedStreamAttempt(): void {
    this.unauthorizedStreamAttemptsTotal += 1;
  }

  recordResynchronization(): void {
    this.resynchronizationsTotal += 1;
  }

  async getOrganizationMetrics(organizationId: string): Promise<OutboxOperationalMetricsDto> {
    const [statsRes, watermarkRes, workerAlive] = await Promise.all([
      this.pool.query<OutboxStatsRow>(
        `SELECT
           count(*) FILTER (WHERE published_at IS NULL AND dead_lettered_at IS NULL)::int AS pending_count,
           count(*) FILTER (WHERE published_at IS NOT NULL)::int AS published_count,
           count(*) FILTER (WHERE published_at IS NULL AND dead_lettered_at IS NULL AND attempts > 0)::int AS failed_count,
           count(*) FILTER (WHERE dead_lettered_at IS NOT NULL)::int AS dead_lettered_count,
           EXTRACT(EPOCH FROM (now() - min(occurred_at) FILTER (WHERE published_at IS NULL AND dead_lettered_at IS NULL)))::float AS oldest_pending_age_seconds,
           avg(EXTRACT(EPOCH FROM (published_at - occurred_at)) * 1000.0) FILTER (WHERE published_at IS NOT NULL)::float AS avg_publish_latency_ms
         FROM outbox_events
         WHERE organization_id = $1`,
        [organizationId]
      ),
      this.pool.query<{ last_sequence: string | number }>(
        `SELECT last_sequence FROM organization_event_counters WHERE organization_id = $1 LIMIT 1`,
        [organizationId]
      ),
      this.valkeyService.isWorkerHeartbeatAlive()
    ]);

    const row = statsRes.rows[0];
    const pendingCount = row?.pending_count ?? 0;
    const oldestAge =
      row?.oldest_pending_age_seconds !== null && row?.oldest_pending_age_seconds !== undefined
        ? Math.max(0, Math.round(row.oldest_pending_age_seconds * 100) / 100)
        : null;
    const avgLatency =
      row?.avg_publish_latency_ms !== null && row?.avg_publish_latency_ms !== undefined
        ? Math.max(0, Math.round(row.avg_publish_latency_ms * 100) / 100)
        : null;

    const workerHealth: OutboxOperationalMetricsDto['workerHealth'] = workerAlive
      ? (row?.dead_lettered_count ?? 0) > 0 || (oldestAge !== null && oldestAge > 30)
        ? 'degraded'
        : 'healthy'
      : pendingCount > 0 && oldestAge !== null && oldestAge > 10
        ? 'degraded'
        : 'stopped';

    return {
      pendingCount,
      publishedCount: row?.published_count ?? 0,
      failedCount: row?.failed_count ?? 0,
      deadLetteredCount: row?.dead_lettered_count ?? 0,
      oldestPendingAgeSeconds: oldestAge,
      averagePublicationLatencyMs: avgLatency,
      workerHealth,
      valkeySubscriberStatus: this.valkeySubscriberStatus,
      activeSseConnections: this.activeSseConnections,
      sseReconnectionsTotal: this.sseReconnectionsTotal,
      catchUpRequestsTotal: this.catchUpRequestsTotal,
      eventReplayCountTotal: this.eventReplayCountTotal,
      unauthorizedStreamAttemptsTotal: this.unauthorizedStreamAttemptsTotal,
      resynchronizationsTotal: this.resynchronizationsTotal,
      highWatermarkSequence: Number(watermarkRes.rows[0]?.last_sequence ?? 0),
      retentionHours: this.envService.env.OUTBOX_RETENTION_HOURS
    };
  }
}
