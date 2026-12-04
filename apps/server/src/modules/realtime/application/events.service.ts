import type { IncomingMessage, ServerResponse } from 'node:http';
import { Inject, Injectable } from '@nestjs/common';
import type {
  DomainEventType,
  EventAggregateType,
  EventVisibilityScope,
  EventsSinceResponseDto,
  RealtimeEventDto,
  SseWakeupPayloadDto
} from '@ch/contracts';
import type { AppDatabase, DatabasePool } from '@ch/database';
import { outboxEvents, userSessions, users } from '@ch/database/schema';
import { and, asc, eq, gt, isNull } from 'drizzle-orm';
import { EnvService } from '../../../bootstrap/env.service.js';
import { DATABASE_POOL, DRIZZLE_DB } from '../../../infrastructure/database/database.module.js';
import type { AuthenticatedPrincipal } from '../../identity-access/index.js';
import { OutboxMetricsService } from '../../outbox/application/outbox-metrics.service.js';
import { CursorService, StaleCursorException } from '../domain/cursor.service.js';
import {
  RealtimeHubService,
  type HubConnectionEntry
} from './realtime-hub.service.js';
import { RealtimeVisibilityService } from './realtime-visibility.service.js';

const MAX_SLOW_CLIENT_DRAIN_MS = 10_000;

@Injectable()
export class EventsService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: AppDatabase,
    @Inject(DATABASE_POOL) private readonly pool: DatabasePool,
    private readonly cursorService: CursorService,
    private readonly visibilityService: RealtimeVisibilityService,
    private readonly hubService: RealtimeHubService,
    private readonly metricsService: OutboxMetricsService,
    private readonly envService: EnvService
  ) {}

  async getHighWatermark(organizationId: string): Promise<number> {
    const res = await this.pool.query<{ last_sequence: string | number }>(
      `SELECT last_sequence FROM organization_event_counters WHERE organization_id = $1 LIMIT 1`,
      [organizationId]
    );
    return Number(res.rows[0]?.last_sequence ?? 0);
  }

  private async getRetentionMinSequence(organizationId: string): Promise<number | null> {
    const res = await this.pool.query<{ min_seq: string | number | null }>(
      `SELECT min(organization_sequence) AS min_seq FROM outbox_events WHERE organization_id = $1`,
      [organizationId]
    );
    const raw = res.rows[0]?.min_seq;
    return raw !== null && raw !== undefined ? Number(raw) : null;
  }

  private async resolveValidatedStartSequence(
    organizationId: string,
    rawCursor: string | undefined,
    defaultToHighWatermark: boolean
  ): Promise<{ startSequence: number; highWatermark: number }> {
    const highWatermark = await this.getHighWatermark(organizationId);
    if (!rawCursor) {
      return {
        startSequence: defaultToHighWatermark ? highWatermark : 0,
        highWatermark
      };
    }

    const decoded = this.cursorService.decodeAndVerify(rawCursor, organizationId);
    const minRetained = await this.getRetentionMinSequence(organizationId);

    if (minRetained !== null && decoded.sequence < minRetained - 1) {
      this.metricsService.recordResynchronization();
      throw new StaleCursorException(minRetained);
    }

    if (minRetained === null && highWatermark > 0 && decoded.sequence < highWatermark) {
      this.metricsService.recordResynchronization();
      throw new StaleCursorException(highWatermark + 1);
    }

    return {
      startSequence: decoded.sequence,
      highWatermark
    };
  }

  async getEventsSince(
    principal: AuthenticatedPrincipal,
    rawCursor?: string,
    limit = 50
  ): Promise<EventsSinceResponseDto> {
    const safeLimit = Math.min(200, Math.max(1, limit));
    const { startSequence, highWatermark } = await this.resolveValidatedStartSequence(
      principal.organizationId,
      rawCursor,
      false
    );

    const rows = await this.db
      .select({
        id: outboxEvents.id,
        organizationId: outboxEvents.organizationId,
        organizationSequence: outboxEvents.organizationSequence,
        eventType: outboxEvents.eventType,
        eventSchemaVersion: outboxEvents.eventSchemaVersion,
        aggregateType: outboxEvents.aggregateType,
        aggregateId: outboxEvents.aggregateId,
        aggregateVersion: outboxEvents.aggregateVersion,
        departmentId: outboxEvents.departmentId,
        projectId: outboxEvents.projectId,
        visibilityScope: outboxEvents.visibilityScope,
        targetUserId: outboxEvents.targetUserId,
        occurredAt: outboxEvents.occurredAt
      })
      .from(outboxEvents)
      .where(
        and(
          eq(outboxEvents.organizationId, principal.organizationId),
          gt(outboxEvents.organizationSequence, startSequence)
        )
      )
      .orderBy(asc(outboxEvents.organizationSequence))
      .limit(safeLimit + 1);

    const hasMore = rows.length > safeLimit;
    const pageRows = hasMore ? rows.slice(0, safeLimit) : rows;
    const visibilityCtx = await this.visibilityService.resolveVisibilityContext(principal);

    const events: RealtimeEventDto[] = [];
    let maxScannedSeq = startSequence;

    for (const row of pageRows) {
      maxScannedSeq = Math.max(maxScannedSeq, row.organizationSequence);
      if (this.visibilityService.canPrincipalViewEvent(principal, visibilityCtx, row)) {
        const cursor = this.cursorService.encode(principal.organizationId, row.organizationSequence);
        events.push({
          eventId: row.id,
          eventType: row.eventType as DomainEventType,
          eventVersion: row.eventSchemaVersion,
          organizationId: row.organizationId,
          organizationSequence: row.organizationSequence,
          aggregateType: row.aggregateType as EventAggregateType,
          aggregateId: row.aggregateId,
          aggregateVersion: row.aggregateVersion,
          occurredAt: row.occurredAt.toISOString(),
          departmentId: row.departmentId,
          projectId: row.projectId,
          visibilityScope: row.visibilityScope as EventVisibilityScope,
          cursor
        });
      }
    }

    const nextCursor =
      maxScannedSeq > startSequence || rawCursor || highWatermark > 0
        ? this.cursorService.encode(principal.organizationId, Math.max(startSequence, maxScannedSeq))
        : null;

    this.metricsService.recordCatchUpRequest(events.length);

    return {
      events,
      nextCursor,
      hasMore,
      highWatermark,
      serverTimestamp: new Date().toISOString()
    };
  }

  private async isSessionStillValid(principal: AuthenticatedPrincipal): Promise<boolean> {
    if (principal.tokenExpiresAt && Date.now() >= principal.tokenExpiresAt) {
      return false;
    }

    const [row] = await this.db
      .select({ id: userSessions.id })
      .from(userSessions)
      .innerJoin(users, eq(userSessions.userId, users.id))
      .where(
        and(
          eq(userSessions.id, principal.sessionId),
          eq(userSessions.userId, principal.userId),
          eq(userSessions.organizationId, principal.organizationId),
          isNull(userSessions.revokedAt),
          gt(userSessions.expiresAt, new Date()),
          isNull(users.deletedAt),
          eq(users.status, 'ACTIVE')
        )
      )
      .limit(1);

    if (!row) {
      return false;
    }

    return this.visibilityService.hasActiveRole(principal.organizationId, principal.userId);
  }

  async streamEvents(
    principal: AuthenticatedPrincipal,
    req: IncomingMessage,
    res: ServerResponse,
    initialCursor?: string
  ): Promise<void> {
    if (initialCursor) {
      this.metricsService.recordSseReconnection();
    }

    const { startSequence, highWatermark } = await this.resolveValidatedStartSequence(
      principal.organizationId,
      initialCursor,
      true
    );

    let currentSequence = startSequence;
    let closed = false;
    let isDraining = false;
    let drainTimer: NodeJS.Timeout | null = null;
    let heartbeatTimer: NodeJS.Timeout | null = null;
    let expiryTimer: NodeJS.Timeout | null = null;
    let hubEntry: HubConnectionEntry | null = null;

    const closeStream = () => {
      if (closed) return;
      closed = true;
      if (heartbeatTimer) clearInterval(heartbeatTimer);
      if (drainTimer) clearTimeout(drainTimer);
      if (expiryTimer) clearTimeout(expiryTimer);
      if (hubEntry) {
        this.hubService.unregisterConnection(hubEntry);
        hubEntry = null;
      }
      if (!res.writableEnded) {
        res.end();
      }
    };

    const safeWrite = (chunk: string): boolean => {
      if (closed || res.writableEnded || res.destroyed) return false;
      const flushed = res.write(chunk);
      if (!flushed) {
        if (!drainTimer) {
          drainTimer = setTimeout(() => {
            // Backpressure guard: terminate stalled slow clients cleanly
            closeStream();
          }, MAX_SLOW_CLIENT_DRAIN_MS);
          drainTimer.unref();
        }
      } else if (drainTimer) {
        clearTimeout(drainTimer);
        drainTimer = null;
      }
      return true;
    };

    const emitFrame = (eventName: string, data: unknown, id?: string) => {
      if (closed) return;
      let frame = '';
      if (id) {
        frame += `id: ${id}\n`;
      }
      frame += `event: ${eventName}\n`;
      frame += `data: ${JSON.stringify(data)}\n\n`;
      safeWrite(frame);
    };

    const drainCatchUpLoop = async () => {
      if (closed || isDraining) return;
      isDraining = true;
      try {
        do {
          if (hubEntry) {
            hubEntry.pendingWakeup = false;
          }
          const valid = await this.isSessionStillValid(principal);
          if (!valid) {
            emitFrame('system.auth_expired', { reason: 'SESSION_EXPIRED_OR_REVOKED' });
            closeStream();
            return;
          }

          let hasMore = true;
          while (hasMore && !closed) {
            const cursorToken = this.cursorService.encode(
              principal.organizationId,
              currentSequence
            );
            const page = await this.getEventsSince(principal, cursorToken, 100);

            for (const ev of page.events) {
              const payload: SseWakeupPayloadDto = {
                eventType: ev.eventType,
                aggregateType: ev.aggregateType,
                aggregateId: ev.aggregateId,
                aggregateVersion: ev.aggregateVersion,
                organizationSequence: ev.organizationSequence,
                departmentId: ev.departmentId,
                projectId: ev.projectId,
                occurredAt: ev.occurredAt,
                cursor: ev.cursor
              };
              emitFrame('resource.updated', payload, ev.cursor);
            }

            if (page.nextCursor) {
              const decodedNext = this.cursorService.decodeAndVerify(
                page.nextCursor,
                principal.organizationId
              );
              if (decodedNext.sequence > currentSequence) {
                currentSequence = decodedNext.sequence;
                if (page.events.length === 0) {
                  // Advance cursor safely across authorization-filtered events without leaking data
                  emitFrame(
                    'system.cursor',
                    { cursor: page.nextCursor, serverTimestamp: page.serverTimestamp },
                    page.nextCursor
                  );
                }
              }
            }
            hasMore = page.hasMore;
          }
        } while (!closed && hubEntry?.pendingWakeup);
      } catch (err) {
        if (err instanceof StaleCursorException) {
          emitFrame('system.resync_required', { reason: 'STALE_CURSOR' });
          closeStream();
          return;
        }
        emitFrame('system.degraded', { reason: 'CATCHUP_TEMPORARILY_UNAVAILABLE' });
      } finally {
        isDraining = false;
      }
    };

    // Write SSE HTTP response headers before registering subscription cleanly
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    res.on('drain', () => {
      if (drainTimer) {
        clearTimeout(drainTimer);
        drainTimer = null;
      }
    });
    req.on('close', closeStream);
    res.on('close', closeStream);
    res.on('error', closeStream);

    // 1. Register local connection FIRST before catch-up query (race prevention Part G2)
    hubEntry = this.hubService.registerConnection(
      principal.organizationId,
      principal.userId,
      () => {
        void drainCatchUpLoop();
      },
      (valkeyStatus) => {
        emitFrame('system.status', {
          valkeyStatus,
          serverTimestamp: new Date().toISOString()
        });
      },
      closeStream
    );

    const initialEncodedCursor = this.cursorService.encode(
      principal.organizationId,
      currentSequence
    );
    emitFrame(
      'system.connected',
      {
        cursor: initialEncodedCursor,
        highWatermark,
        valkeyStatus: this.metricsService.getValkeySubscriberStatus(),
        serverTimestamp: new Date().toISOString()
      },
      initialEncodedCursor
    );

    // 2. Schedule token expiration close timer if JWT exp is present
    if (principal.tokenExpiresAt) {
      const remainingMs = Math.max(0, principal.tokenExpiresAt - Date.now());
      expiryTimer = setTimeout(() => {
        emitFrame('system.auth_expired', { reason: 'ACCESS_TOKEN_EXPIRED' });
        closeStream();
      }, remainingMs);
      expiryTimer.unref();
    }

    // 3. Periodic heartbeat comment + active session revocation guard
    const heartbeatMs = this.envService.env.SSE_HEARTBEAT_INTERVAL_MS;
    heartbeatTimer = setInterval(() => {
      if (closed) return;
      void this.isSessionStillValid(principal).then((stillValid) => {
        if (!stillValid) {
          emitFrame('system.auth_expired', { reason: 'SESSION_REVOKED' });
          closeStream();
          return;
        }
        safeWrite(`: heartbeat ${new Date().toISOString()}\n\n`);
      });
    }, heartbeatMs);
    heartbeatTimer.unref();

    // 4. Initial durable catch-up replay from PostgreSQL
    await drainCatchUpLoop();
  }
}
