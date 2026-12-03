import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { NotificationDto } from '@ch/contracts';
import type { AppDatabase } from '@ch/database';
import { notifications, users } from '@ch/database/schema';
import { and, desc, eq, isNotNull, isNull, sql } from 'drizzle-orm';
import { DRIZZLE_DB } from '../../infrastructure/database/database.module.js';
import type { AuthenticatedPrincipal } from '../identity-access/index.js';

export type NotificationType =
  | 'TASK_ASSIGNED'
  | 'TASK_REASSIGNED'
  | 'TASK_STATUS_CHANGED'
  | 'PROJECT_MEMBER_ADDED'
  | 'TASK_COMMENT_ADDED';

export interface CreateNotificationInput {
  organizationId: string;
  recipientUserId: string;
  actorUserId?: string | null;
  notificationType: NotificationType;
  title: string;
  description: string;
  relatedResourceType?: string | null;
  relatedResourceId?: string | null;
}

@Injectable()
export class NotificationsService {
  constructor(@Inject(DRIZZLE_DB) private readonly db: AppDatabase) {}

  async create(input: CreateNotificationInput, tx?: AppDatabase): Promise<void> {
    if (input.actorUserId && input.recipientUserId === input.actorUserId) {
      // Do not notify a user for their own self-performed action
      return;
    }

    const executor = tx ?? this.db;
    await executor.insert(notifications).values({
      organizationId: input.organizationId,
      recipientUserId: input.recipientUserId,
      actorUserId: input.actorUserId ?? null,
      notificationType: input.notificationType,
      title: input.title.slice(0, 200),
      description: input.description,
      relatedResourceType: input.relatedResourceType ?? null,
      relatedResourceId: input.relatedResourceId ?? null
    });
  }

  async list(
    principal: AuthenticatedPrincipal,
    query: { page: number; limit: number; unreadOnly?: boolean }
  ): Promise<{ items: NotificationDto[]; totalElements: number }> {
    const conditions = [
      eq(notifications.organizationId, principal.organizationId),
      eq(notifications.recipientUserId, principal.userId)
    ];
    if (query.unreadOnly === true) {
      conditions.push(isNull(notifications.readAt));
    } else if (query.unreadOnly === false) {
      conditions.push(isNotNull(notifications.readAt));
    }

    const whereClause = and(...conditions);
    const offset = (query.page - 1) * query.limit;

    const [countRow, rows] = await Promise.all([
      this.db
        .select({ count: sql<number>`count(*)::int` })
        .from(notifications)
        .where(whereClause),
      this.db
        .select({
          id: notifications.id,
          organizationId: notifications.organizationId,
          recipientUserId: notifications.recipientUserId,
          actorUserId: notifications.actorUserId,
          actorName: users.fullName,
          notificationType: notifications.notificationType,
          title: notifications.title,
          description: notifications.description,
          relatedResourceType: notifications.relatedResourceType,
          relatedResourceId: notifications.relatedResourceId,
          readAt: notifications.readAt,
          createdAt: notifications.createdAt
        })
        .from(notifications)
        .leftJoin(users, eq(notifications.actorUserId, users.id))
        .where(whereClause)
        .orderBy(desc(notifications.createdAt))
        .limit(query.limit)
        .offset(offset)
    ]);

    return {
      totalElements: countRow[0]?.count ?? 0,
      items: rows.map((row) => ({
        id: row.id,
        organizationId: row.organizationId,
        recipientUserId: row.recipientUserId,
        actorUserId: row.actorUserId,
        actorName: row.actorName,
        notificationType: row.notificationType,
        title: row.title,
        description: row.description,
        relatedResourceType: row.relatedResourceType,
        relatedResourceId: row.relatedResourceId,
        readAt: row.readAt ? row.readAt.toISOString() : null,
        createdAt: row.createdAt.toISOString()
      }))
    };
  }

  async getUnreadCount(principal: AuthenticatedPrincipal): Promise<{ unreadCount: number }> {
    const [row] = await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(notifications)
      .where(
        and(
          eq(notifications.organizationId, principal.organizationId),
          eq(notifications.recipientUserId, principal.userId),
          isNull(notifications.readAt)
        )
      );
    return { unreadCount: row?.count ?? 0 };
  }

  async getById(principal: AuthenticatedPrincipal, notificationId: string): Promise<NotificationDto> {
    const [row] = await this.db
      .select({
        id: notifications.id,
        organizationId: notifications.organizationId,
        recipientUserId: notifications.recipientUserId,
        actorUserId: notifications.actorUserId,
        actorName: users.fullName,
        notificationType: notifications.notificationType,
        title: notifications.title,
        description: notifications.description,
        relatedResourceType: notifications.relatedResourceType,
        relatedResourceId: notifications.relatedResourceId,
        readAt: notifications.readAt,
        createdAt: notifications.createdAt
      })
      .from(notifications)
      .leftJoin(users, eq(notifications.actorUserId, users.id))
      .where(
        and(
          eq(notifications.id, notificationId),
          eq(notifications.organizationId, principal.organizationId),
          eq(notifications.recipientUserId, principal.userId)
        )
      )
      .limit(1);

    if (!row) {
      throw new NotFoundException('Notification not found');
    }

    return {
      id: row.id,
      organizationId: row.organizationId,
      recipientUserId: row.recipientUserId,
      actorUserId: row.actorUserId,
      actorName: row.actorName,
      notificationType: row.notificationType,
      title: row.title,
      description: row.description,
      relatedResourceType: row.relatedResourceType,
      relatedResourceId: row.relatedResourceId,
      readAt: row.readAt ? row.readAt.toISOString() : null,
      createdAt: row.createdAt.toISOString()
    };
  }

  async markRead(
    principal: AuthenticatedPrincipal,
    notificationId: string
  ): Promise<NotificationDto> {
    const existing = await this.getById(principal, notificationId);
    if (existing.readAt) {
      return existing;
    }

    const now = new Date();
    await this.db
      .update(notifications)
      .set({ readAt: now })
      .where(
        and(
          eq(notifications.id, notificationId),
          eq(notifications.organizationId, principal.organizationId),
          eq(notifications.recipientUserId, principal.userId)
        )
      );

    return { ...existing, readAt: now.toISOString() };
  }

  async markAllRead(principal: AuthenticatedPrincipal): Promise<{ markedCount: number }> {
    const updated = await this.db
      .update(notifications)
      .set({ readAt: new Date() })
      .where(
        and(
          eq(notifications.organizationId, principal.organizationId),
          eq(notifications.recipientUserId, principal.userId),
          isNull(notifications.readAt)
        )
      )
      .returning({ id: notifications.id });

    return { markedCount: updated.length };
  }
}
