import { Inject, Injectable } from '@nestjs/common';
import type { TaskCommentDto, TaskDto, TaskPriority, TaskStatus } from '@ch/contracts';
import type { AppDatabase } from '@ch/database';
import {
  departments,
  projects,
  taskComments,
  tasks,
  users
} from '@ch/database/schema';
import {
  and,
  asc,
  desc,
  eq,
  ilike,
  inArray,
  isNull,
  or,
  sql
} from 'drizzle-orm';
import { DRIZZLE_DB } from '../../../infrastructure/database/database.module.js';

export interface ListTasksFilter {
  organizationId: string;
  projectId?: string;
  departmentId?: string;
  parentTaskId?: string;
  assigneeUserId?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  overdueOnly?: boolean;
  restrictToScopes: boolean;
  allowedDepartmentIds?: string[] | null;
  memberProjectIds?: string[] | null;
  q?: string;
  sort?: string;
  page: number;
  limit: number;
}

@Injectable()
export class TaskRepository {
  constructor(@Inject(DRIZZLE_DB) private readonly db: AppDatabase) {}

  async list(filter: ListTasksFilter): Promise<{ items: TaskDto[]; totalElements: number }> {
    const conditions = [
      eq(tasks.organizationId, filter.organizationId),
      isNull(tasks.deletedAt)
    ];

    if (filter.restrictToScopes) {
      const scopeBranches = [];
      if (filter.allowedDepartmentIds && filter.allowedDepartmentIds.length > 0) {
        scopeBranches.push(inArray(tasks.departmentId, filter.allowedDepartmentIds));
      }
      if (filter.memberProjectIds && filter.memberProjectIds.length > 0) {
        scopeBranches.push(inArray(tasks.projectId, filter.memberProjectIds));
      }
      if (scopeBranches.length === 0) {
        return { items: [], totalElements: 0 };
      }
      conditions.push(or(...scopeBranches)!);
    }

    if (filter.projectId) conditions.push(eq(tasks.projectId, filter.projectId));
    if (filter.departmentId) conditions.push(eq(tasks.departmentId, filter.departmentId));
    if (filter.parentTaskId) conditions.push(eq(tasks.parentTaskId, filter.parentTaskId));
    if (filter.assigneeUserId) conditions.push(eq(tasks.assigneeUserId, filter.assigneeUserId));
    if (filter.status) conditions.push(eq(tasks.status, filter.status));
    if (filter.priority) conditions.push(eq(tasks.priority, filter.priority));
    if (filter.overdueOnly) {
      const now = new Date();
      conditions.push(
        sql`${tasks.dueDate} < ${now} AND ${tasks.status} NOT IN ('DONE', 'CANCELLED')`
      );
    }
    if (filter.q && filter.q.trim().length > 0) {
      const pattern = `%${filter.q.trim()}%`;
      conditions.push(
        or(
          ilike(tasks.code, pattern),
          ilike(tasks.title, pattern),
          ilike(tasks.description, pattern)
        )!
      );
    }

    const whereClause = and(...conditions);
    const offset = (filter.page - 1) * filter.limit;

    const orderBy =
      filter.sort === 'dueDate'
        ? [asc(tasks.dueDate), desc(tasks.updatedAt)]
        : filter.sort === 'createdAt'
          ? [asc(tasks.createdAt)]
          : filter.sort === 'title'
            ? [asc(tasks.title)]
            : [desc(tasks.updatedAt), desc(tasks.createdAt)];

    const [countRow, rows] = await Promise.all([
      this.db
        .select({ count: sql<number>`count(*)::int` })
        .from(tasks)
        .where(whereClause),
      this.db
        .select({
          task: tasks,
          projectCode: projects.code,
          projectName: projects.name,
          departmentCode: departments.code,
          departmentName: departments.name,
          assigneeName: users.fullName,
          assigneeEmail: users.email
        })
        .from(tasks)
        .innerJoin(projects, eq(tasks.projectId, projects.id))
        .innerJoin(departments, eq(tasks.departmentId, departments.id))
        .leftJoin(users, eq(tasks.assigneeUserId, users.id))
        .where(whereClause)
        .orderBy(...orderBy)
        .limit(filter.limit)
        .offset(offset)
    ]);

    const ids = rows.map((r) => r.task.id);
    const { subtaskCounts, commentCounts } = await this.getCountsByTaskIds(ids);

    return {
      totalElements: countRow[0]?.count ?? 0,
      items: rows.map((r) => ({
        id: r.task.id,
        organizationId: r.task.organizationId,
        projectId: r.task.projectId,
        projectCode: r.projectCode,
        projectName: r.projectName,
        departmentId: r.task.departmentId,
        departmentCode: r.departmentCode,
        departmentName: r.departmentName,
        parentTaskId: r.task.parentTaskId,
        code: r.task.code,
        title: r.task.title,
        description: r.task.description,
        status: r.task.status as TaskStatus,
        priority: r.task.priority as TaskPriority,
        assigneeUserId: r.task.assigneeUserId,
        assigneeName: r.assigneeName,
        assigneeEmail: r.assigneeEmail,
        createdByUserId: r.task.createdByUserId,
        updatedByUserId: r.task.updatedByUserId,
        startDate: r.task.startDate ? r.task.startDate.toISOString() : null,
        dueDate: r.task.dueDate ? r.task.dueDate.toISOString() : null,
        completedAt: r.task.completedAt ? r.task.completedAt.toISOString() : null,
        version: r.task.version,
        subtaskCount: subtaskCounts.get(r.task.id) ?? 0,
        commentCount: commentCounts.get(r.task.id) ?? 0,
        createdAt: r.task.createdAt.toISOString(),
        updatedAt: r.task.updatedAt.toISOString()
      }))
    };
  }

  private async getCountsByTaskIds(taskIds: string[]) {
    const subtaskCounts = new Map<string, number>();
    const commentCounts = new Map<string, number>();
    if (taskIds.length === 0) {
      return { subtaskCounts, commentCounts };
    }

    const [subRows, comRows] = await Promise.all([
      this.db
        .select({ parentId: tasks.parentTaskId, count: sql<number>`count(*)::int` })
        .from(tasks)
        .where(and(inArray(tasks.parentTaskId, taskIds), isNull(tasks.deletedAt)))
        .groupBy(tasks.parentTaskId),
      this.db
        .select({ taskId: taskComments.taskId, count: sql<number>`count(*)::int` })
        .from(taskComments)
        .where(and(inArray(taskComments.taskId, taskIds), isNull(taskComments.deletedAt)))
        .groupBy(taskComments.taskId)
    ]);

    for (const s of subRows) {
      if (s.parentId) subtaskCounts.set(s.parentId, s.count);
    }
    for (const c of comRows) {
      commentCounts.set(c.taskId, c.count);
    }

    return { subtaskCounts, commentCounts };
  }

  async findById(organizationId: string, taskId: string): Promise<TaskDto | null> {
    const [row] = await this.db
      .select({
        task: tasks,
        projectCode: projects.code,
        projectName: projects.name,
        departmentCode: departments.code,
        departmentName: departments.name,
        assigneeName: users.fullName,
        assigneeEmail: users.email
      })
      .from(tasks)
      .innerJoin(projects, eq(tasks.projectId, projects.id))
      .innerJoin(departments, eq(tasks.departmentId, departments.id))
      .leftJoin(users, eq(tasks.assigneeUserId, users.id))
      .where(
        and(
          eq(tasks.id, taskId),
          eq(tasks.organizationId, organizationId),
          isNull(tasks.deletedAt)
        )
      )
      .limit(1);

    if (!row) return null;

    const [creatorRow] = await this.db
      .select({ fullName: users.fullName })
      .from(users)
      .where(eq(users.id, row.task.createdByUserId))
      .limit(1);

    const { subtaskCounts, commentCounts } = await this.getCountsByTaskIds([row.task.id]);

    return {
      id: row.task.id,
      organizationId: row.task.organizationId,
      projectId: row.task.projectId,
      projectCode: row.projectCode,
      projectName: row.projectName,
      departmentId: row.task.departmentId,
      departmentCode: row.departmentCode,
      departmentName: row.departmentName,
      parentTaskId: row.task.parentTaskId,
      code: row.task.code,
      title: row.task.title,
      description: row.task.description,
      status: row.task.status as TaskStatus,
      priority: row.task.priority as TaskPriority,
      assigneeUserId: row.task.assigneeUserId,
      assigneeName: row.assigneeName,
      assigneeEmail: row.assigneeEmail,
      createdByUserId: row.task.createdByUserId,
      createdByName: creatorRow?.fullName ?? null,
      updatedByUserId: row.task.updatedByUserId,
      startDate: row.task.startDate ? row.task.startDate.toISOString() : null,
      dueDate: row.task.dueDate ? row.task.dueDate.toISOString() : null,
      completedAt: row.task.completedAt ? row.task.completedAt.toISOString() : null,
      version: row.task.version,
      subtaskCount: subtaskCounts.get(row.task.id) ?? 0,
      commentCount: commentCounts.get(row.task.id) ?? 0,
      createdAt: row.task.createdAt.toISOString(),
      updatedAt: row.task.updatedAt.toISOString()
    };
  }

  async nextSequenceCode(
    organizationId: string,
    projectId: string,
    projectCode: string,
    tx?: AppDatabase
  ): Promise<string> {
    const executor = tx ?? this.db;
    const [row] = await executor
      .select({ count: sql<number>`count(*)::int` })
      .from(tasks)
      .where(and(eq(tasks.organizationId, organizationId), eq(tasks.projectId, projectId)));
    const nextNum = (row?.count ?? 0) + 1;
    return `${projectCode}-T${nextNum}`;
  }

  async updateOptimistic(
    organizationId: string,
    taskId: string,
    expectedVersion: number,
    patch: Partial<typeof tasks.$inferInsert>,
    tx?: AppDatabase
  ): Promise<typeof tasks.$inferSelect | null> {
    const executor = tx ?? this.db;
    const [updated] = await executor
      .update(tasks)
      .set({
        ...patch,
        version: expectedVersion + 1,
        updatedAt: new Date()
      })
      .where(
        and(
          eq(tasks.id, taskId),
          eq(tasks.organizationId, organizationId),
          eq(tasks.version, expectedVersion),
          isNull(tasks.deletedAt)
        )
      )
      .returning();

    return updated ?? null;
  }

  async listComments(organizationId: string, taskId: string): Promise<TaskCommentDto[]> {
    const rows = await this.db
      .select({
        comment: taskComments,
        authorName: users.fullName,
        authorEmail: users.email
      })
      .from(taskComments)
      .innerJoin(users, eq(taskComments.authorUserId, users.id))
      .where(
        and(
          eq(taskComments.organizationId, organizationId),
          eq(taskComments.taskId, taskId),
          isNull(taskComments.deletedAt)
        )
      )
      .orderBy(asc(taskComments.createdAt));

    return rows.map((r) => ({
      id: r.comment.id,
      organizationId: r.comment.organizationId,
      taskId: r.comment.taskId,
      authorUserId: r.comment.authorUserId,
      authorName: r.authorName,
      authorEmail: r.authorEmail,
      content: r.comment.content,
      isEdited: r.comment.isEdited,
      createdAt: r.comment.createdAt.toISOString(),
      updatedAt: r.comment.updatedAt.toISOString()
    }));
  }
}
