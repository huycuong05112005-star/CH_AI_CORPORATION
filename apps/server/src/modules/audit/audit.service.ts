import { Inject, Injectable } from '@nestjs/common';
import type { AuditLogDto } from '@ch/contracts';
import type { AppDatabase } from '@ch/database';
import { auditLogs, users } from '@ch/database/schema';
import { and, desc, eq, ilike, or, sql } from 'drizzle-orm';
import { DRIZZLE_DB } from '../../infrastructure/database/database.module.js';

const SENSITIVE_KEY_PATTERN =
  /password|secret|token|cookie|authorization|apikey|credential|hash/i;

export function sanitizeAuditMetadata(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeAuditMetadata(item));
  }
  if (value !== null && typeof value === 'object') {
    const sanitized: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        sanitized[key] = '[REDACTED]';
      } else {
        sanitized[key] = sanitizeAuditMetadata(entry);
      }
    }
    return sanitized;
  }
  return value;
}

export interface RecordAuditInput {
  organizationId: string;
  actorUserId?: string | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  correlationId: string;
  metadata?: Record<string, unknown>;
}

export interface ListAuditLogsQuery {
  organizationId: string;
  page: number;
  limit: number;
  action?: string;
  resourceType?: string;
  q?: string;
}

@Injectable()
export class AuditService {
  constructor(@Inject(DRIZZLE_DB) private readonly db: AppDatabase) {}

  async record(input: RecordAuditInput, tx?: AppDatabase): Promise<void> {
    const executor = tx ?? this.db;
    const cleanMeta = sanitizeAuditMetadata(input.metadata ?? {}) as Record<string, unknown>;
    await executor.insert(auditLogs).values({
      organizationId: input.organizationId,
      actorUserId: input.actorUserId ?? null,
      action: input.action,
      resourceType: input.resourceType,
      resourceId: input.resourceId ?? null,
      correlationId: input.correlationId,
      metadata: cleanMeta
    });
  }

  async list(query: ListAuditLogsQuery): Promise<{
    items: AuditLogDto[];
    totalElements: number;
  }> {
    const conditions = [eq(auditLogs.organizationId, query.organizationId)];

    if (query.action) {
      conditions.push(eq(auditLogs.action, query.action));
    }
    if (query.resourceType) {
      conditions.push(eq(auditLogs.resourceType, query.resourceType));
    }
    if (query.q && query.q.trim().length > 0) {
      const pattern = `%${query.q.trim()}%`;
      conditions.push(
        or(
          ilike(auditLogs.action, pattern),
          ilike(auditLogs.resourceType, pattern),
          ilike(auditLogs.resourceId, pattern),
          ilike(auditLogs.correlationId, pattern)
        )!
      );
    }

    const whereClause = and(...conditions);
    const offset = (query.page - 1) * query.limit;

    const [countResult, rows] = await Promise.all([
      this.db
        .select({ count: sql<number>`count(*)::int` })
        .from(auditLogs)
        .where(whereClause),
      this.db
        .select({
          id: auditLogs.id,
          organizationId: auditLogs.organizationId,
          actorUserId: auditLogs.actorUserId,
          actorEmail: users.email,
          action: auditLogs.action,
          resourceType: auditLogs.resourceType,
          resourceId: auditLogs.resourceId,
          correlationId: auditLogs.correlationId,
          metadata: auditLogs.metadata,
          createdAt: auditLogs.createdAt
        })
        .from(auditLogs)
        .leftJoin(users, eq(auditLogs.actorUserId, users.id))
        .where(whereClause)
        .orderBy(desc(auditLogs.createdAt))
        .limit(query.limit)
        .offset(offset)
    ]);

    return {
      totalElements: countResult[0]?.count ?? 0,
      items: rows.map((row) => ({
        id: row.id,
        organizationId: row.organizationId,
        actorUserId: row.actorUserId,
        actorEmail: row.actorEmail ?? null,
        action: row.action,
        resourceType: row.resourceType,
        resourceId: row.resourceId,
        correlationId: row.correlationId,
        metadata: row.metadata,
        createdAt: row.createdAt.toISOString()
      }))
    };
  }
}
