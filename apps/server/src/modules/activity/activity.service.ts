import { Inject, Injectable } from '@nestjs/common';
import type { ActivityEventDto } from '@ch/contracts';
import type { AppDatabase } from '@ch/database';
import { activityEvents, projectMembers, users } from '@ch/database/schema';
import { and, desc, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import { DRIZZLE_DB } from '../../infrastructure/database/database.module.js';
import { sanitizeAuditMetadata } from '../audit/audit.service.js';
import { AuthorizationService, type AuthenticatedPrincipal } from '../identity-access/index.js';

export type ActivityEventType =
  | 'PROJECT_CREATED'
  | 'PROJECT_UPDATED'
  | 'PROJECT_ARCHIVED'
  | 'PROJECT_MEMBER_ADDED'
  | 'PROJECT_MEMBER_REMOVED'
  | 'TASK_CREATED'
  | 'TASK_UPDATED'
  | 'TASK_ASSIGNED'
  | 'TASK_STATUS_CHANGED'
  | 'TASK_PRIORITY_CHANGED'
  | 'TASK_COMPLETED'
  | 'TASK_REOPENED'
  | 'TASK_COMMENT_ADDED'
  | 'FILE_ATTACHED'
  | 'FILE_REMOVED';

export interface RecordActivityInput {
  organizationId: string;
  departmentId?: string | null;
  projectId?: string | null;
  taskId?: string | null;
  actorUserId?: string | null;
  eventType: ActivityEventType;
  resourceType: string;
  resourceId: string;
  summary: string;
  metadata?: Record<string, unknown>;
}

export interface ListActivityQuery {
  page: number;
  limit: number;
  departmentId?: string;
  projectId?: string;
  taskId?: string;
  eventType?: string;
  q?: string;
}

@Injectable()
export class ActivityService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: AppDatabase,
    private readonly authorizationService: AuthorizationService
  ) {}

  async record(input: RecordActivityInput, tx?: AppDatabase): Promise<void> {
    const executor = tx ?? this.db;
    const cleanMetadata = sanitizeAuditMetadata(input.metadata ?? {}) as Record<string, unknown>;

    await executor.insert(activityEvents).values({
      organizationId: input.organizationId,
      departmentId: input.departmentId ?? null,
      projectId: input.projectId ?? null,
      taskId: input.taskId ?? null,
      actorUserId: input.actorUserId ?? null,
      eventType: input.eventType,
      resourceType: input.resourceType,
      resourceId: input.resourceId,
      summary: input.summary.slice(0, 500),
      metadata: cleanMetadata
    });
  }

  async list(
    principal: AuthenticatedPrincipal,
    query: ListActivityQuery
  ): Promise<{ items: ActivityEventDto[]; totalElements: number }> {
    const conditions = [eq(activityEvents.organizationId, principal.organizationId)];

    if (!this.authorizationService.isOrgAdmin(principal)) {
      const memberProjects = await this.db
        .select({ projectId: projectMembers.projectId })
        .from(projectMembers)
        .where(
          and(
            eq(projectMembers.organizationId, principal.organizationId),
            eq(projectMembers.userId, principal.userId),
            eq(projectMembers.status, 'ACTIVE')
          )
        );
      const allowedProjectIds = memberProjects.map((m) => m.projectId);
      const scopeConditions = [];
      if (allowedProjectIds.length > 0) {
        scopeConditions.push(inArray(activityEvents.projectId, allowedProjectIds));
      }
      if (principal.departmentScopes.length > 0) {
        scopeConditions.push(inArray(activityEvents.departmentId, principal.departmentScopes));
      }
      if (scopeConditions.length === 0) {
        return { items: [], totalElements: 0 };
      }
      conditions.push(or(...scopeConditions)!);
    }

    if (query.departmentId) {
      conditions.push(eq(activityEvents.departmentId, query.departmentId));
    }
    if (query.projectId) {
      conditions.push(eq(activityEvents.projectId, query.projectId));
    }
    if (query.taskId) {
      conditions.push(eq(activityEvents.taskId, query.taskId));
    }
    if (query.eventType) {
      conditions.push(eq(activityEvents.eventType, query.eventType));
    }
    if (query.q && query.q.trim().length > 0) {
      const pattern = `%${query.q.trim()}%`;
      conditions.push(
        or(
          ilike(activityEvents.eventType, pattern),
          ilike(activityEvents.summary, pattern),
          ilike(activityEvents.resourceType, pattern)
        )!
      );
    }

    const whereClause = and(...conditions);
    const offset = (query.page - 1) * query.limit;

    const [countRow, rows] = await Promise.all([
      this.db
        .select({ count: sql<number>`count(*)::int` })
        .from(activityEvents)
        .where(whereClause),
      this.db
        .select({
          id: activityEvents.id,
          organizationId: activityEvents.organizationId,
          departmentId: activityEvents.departmentId,
          projectId: activityEvents.projectId,
          taskId: activityEvents.taskId,
          actorUserId: activityEvents.actorUserId,
          actorName: users.fullName,
          actorEmail: users.email,
          eventType: activityEvents.eventType,
          resourceType: activityEvents.resourceType,
          resourceId: activityEvents.resourceId,
          summary: activityEvents.summary,
          metadata: activityEvents.metadata,
          createdAt: activityEvents.createdAt
        })
        .from(activityEvents)
        .leftJoin(users, eq(activityEvents.actorUserId, users.id))
        .where(whereClause)
        .orderBy(desc(activityEvents.createdAt))
        .limit(query.limit)
        .offset(offset)
    ]);

    return {
      totalElements: countRow[0]?.count ?? 0,
      items: rows.map((row) => ({
        id: row.id,
        organizationId: row.organizationId,
        departmentId: row.departmentId,
        projectId: row.projectId,
        taskId: row.taskId,
        actorUserId: row.actorUserId,
        actorName: row.actorName,
        actorEmail: row.actorEmail,
        eventType: row.eventType,
        resourceType: row.resourceType,
        resourceId: row.resourceId,
        summary: row.summary,
        metadata: row.metadata,
        createdAt: row.createdAt.toISOString()
      }))
    };
  }
}
