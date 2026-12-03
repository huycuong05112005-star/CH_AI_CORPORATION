import { Inject, Injectable } from '@nestjs/common';
import type {
  ProjectDto,
  ProjectMemberDto,
  ProjectMemberRole,
  ProjectMemberStatus,
  ProjectPriority,
  ProjectStatus,
  ProjectTaskStatsDto,
  TaskDto,
  TaskPriority,
  TaskStatus
} from '@ch/contracts';
import type { AppDatabase } from '@ch/database';
import {
  departments,
  projectMembers,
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
  ne,
  or,
  sql
} from 'drizzle-orm';
import { DRIZZLE_DB } from '../../../infrastructure/database/database.module.js';
import { buildProjectTaskStats } from '../domain/project-rules.js';

export interface ListProjectsFilter {
  organizationId: string;
  departmentId?: string;
  status?: ProjectStatus;
  priority?: ProjectPriority;
  includeArchived?: boolean;
  allowedDepartmentIds?: string[] | null;
  memberProjectIds?: string[] | null;
  restrictToScopes: boolean;
  q?: string;
  sort?: string;
  page: number;
  limit: number;
}

@Injectable()
export class ProjectRepository {
  constructor(@Inject(DRIZZLE_DB) private readonly db: AppDatabase) {}

  private toDto(
    row: typeof projects.$inferSelect,
    extra?: {
      departmentCode?: string | null;
      departmentName?: string | null;
      ownerName?: string | null;
      managerName?: string | null;
      stats?: ProjectTaskStatsDto;
    }
  ): ProjectDto {
    return {
      id: row.id,
      organizationId: row.organizationId,
      departmentId: row.departmentId,
      departmentCode: extra?.departmentCode ?? null,
      departmentName: extra?.departmentName ?? null,
      code: row.code,
      name: row.name,
      summary: row.summary,
      description: row.description,
      ownerUserId: row.ownerUserId,
      ownerName: extra?.ownerName ?? null,
      managerUserId: row.managerUserId,
      managerName: extra?.managerName ?? null,
      status: row.status as ProjectStatus,
      priority: row.priority as ProjectPriority,
      startDate: row.startDate ? row.startDate.toISOString() : null,
      dueDate: row.dueDate ? row.dueDate.toISOString() : null,
      completedAt: row.completedAt ? row.completedAt.toISOString() : null,
      createdByUserId: row.createdByUserId,
      updatedByUserId: row.updatedByUserId,
      version: row.version,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      ...(extra?.stats ? { stats: extra.stats } : {})
    };
  }

  async getStatsByProjectIds(
    organizationId: string,
    projectIds: string[]
  ): Promise<Map<string, ProjectTaskStatsDto>> {
    const result = new Map<string, ProjectTaskStatsDto>();
    if (projectIds.length === 0) {
      return result;
    }

    const now = new Date();
    const rows = await this.db
      .select({
        projectId: tasks.projectId,
        totalTasks: sql<number>`count(*)::int`,
        cancelledTasks: sql<number>`count(*) filter (where ${tasks.status} = 'CANCELLED')::int`,
        doneTasks: sql<number>`count(*) filter (where ${tasks.status} = 'DONE')::int`,
        inProgressTasks: sql<number>`count(*) filter (where ${tasks.status} = 'IN_PROGRESS')::int`,
        blockedTasks: sql<number>`count(*) filter (where ${tasks.status} = 'BLOCKED')::int`,
        overdueTasks: sql<number>`count(*) filter (where ${tasks.dueDate} < ${now} and ${tasks.status} not in ('DONE', 'CANCELLED'))::int`
      })
      .from(tasks)
      .where(
        and(
          eq(tasks.organizationId, organizationId),
          inArray(tasks.projectId, projectIds),
          isNull(tasks.deletedAt)
        )
      )
      .groupBy(tasks.projectId);

    for (const row of rows) {
      result.set(row.projectId, buildProjectTaskStats(row));
    }

    for (const pid of projectIds) {
      if (!result.has(pid)) {
        result.set(
          pid,
          buildProjectTaskStats({
            totalTasks: 0,
            cancelledTasks: 0,
            doneTasks: 0,
            inProgressTasks: 0,
            blockedTasks: 0,
            overdueTasks: 0
          })
        );
      }
    }

    return result;
  }

  async list(filter: ListProjectsFilter): Promise<{ items: ProjectDto[]; totalElements: number }> {
    const conditions = [
      eq(projects.organizationId, filter.organizationId),
      isNull(projects.deletedAt)
    ];

    if (filter.restrictToScopes) {
      const scopeBranches = [];
      if (filter.allowedDepartmentIds && filter.allowedDepartmentIds.length > 0) {
        scopeBranches.push(inArray(projects.departmentId, filter.allowedDepartmentIds));
      }
      if (filter.memberProjectIds && filter.memberProjectIds.length > 0) {
        scopeBranches.push(inArray(projects.id, filter.memberProjectIds));
      }
      if (scopeBranches.length === 0) {
        return { items: [], totalElements: 0 };
      }
      conditions.push(or(...scopeBranches)!);
    }

    if (filter.departmentId) {
      conditions.push(eq(projects.departmentId, filter.departmentId));
    }
    if (filter.status) {
      conditions.push(eq(projects.status, filter.status));
    } else if (!filter.includeArchived) {
      conditions.push(ne(projects.status, 'ARCHIVED'));
    }
    if (filter.priority) {
      conditions.push(eq(projects.priority, filter.priority));
    }
    if (filter.q && filter.q.trim().length > 0) {
      const pattern = `%${filter.q.trim()}%`;
      conditions.push(
        or(
          ilike(projects.code, pattern),
          ilike(projects.name, pattern),
          ilike(projects.summary, pattern)
        )!
      );
    }

    const whereClause = and(...conditions);
    const offset = (filter.page - 1) * filter.limit;

    const orderByClause =
      filter.sort === 'name'
        ? [asc(projects.name)]
        : filter.sort === '-name'
          ? [desc(projects.name)]
          : filter.sort === 'dueDate'
            ? [asc(projects.dueDate), desc(projects.updatedAt)]
            : filter.sort === 'createdAt'
              ? [asc(projects.createdAt)]
              : [desc(projects.updatedAt), desc(projects.createdAt)];

    const [countRow, rows] = await Promise.all([
      this.db
        .select({ count: sql<number>`count(*)::int` })
        .from(projects)
        .where(whereClause),
      this.db
        .select({
          project: projects,
          departmentCode: departments.code,
          departmentName: departments.name,
          ownerName: users.fullName
        })
        .from(projects)
        .leftJoin(departments, eq(projects.departmentId, departments.id))
        .leftJoin(users, eq(projects.ownerUserId, users.id))
        .where(whereClause)
        .orderBy(...orderByClause)
        .limit(filter.limit)
        .offset(offset)
    ]);

    const projectIds = rows.map((r) => r.project.id);
    const statsMap = await this.getStatsByProjectIds(filter.organizationId, projectIds);

    return {
      totalElements: countRow[0]?.count ?? 0,
      items: rows.map((r) =>
        this.toDto(r.project, {
          departmentCode: r.departmentCode,
          departmentName: r.departmentName,
          ownerName: r.ownerName,
          stats: statsMap.get(r.project.id)
        })
      )
    };
  }

  async findById(organizationId: string, projectId: string): Promise<ProjectDto | null> {
    const [row] = await this.db
      .select({
        project: projects,
        departmentCode: departments.code,
        departmentName: departments.name,
        ownerName: users.fullName
      })
      .from(projects)
      .leftJoin(departments, eq(projects.departmentId, departments.id))
      .leftJoin(users, eq(projects.ownerUserId, users.id))
      .where(
        and(
          eq(projects.id, projectId),
          eq(projects.organizationId, organizationId),
          isNull(projects.deletedAt)
        )
      )
      .limit(1);

    if (!row) return null;

    let managerName: string | null = null;
    if (row.project.managerUserId) {
      const [mgr] = await this.db
        .select({ fullName: users.fullName })
        .from(users)
        .where(eq(users.id, row.project.managerUserId))
        .limit(1);
      managerName = mgr?.fullName ?? null;
    }

    const statsMap = await this.getStatsByProjectIds(organizationId, [row.project.id]);
    return this.toDto(row.project, {
      departmentCode: row.departmentCode,
      departmentName: row.departmentName,
      ownerName: row.ownerName,
      managerName,
      stats: statsMap.get(row.project.id)
    });
  }

  async findByCode(organizationId: string, code: string): Promise<typeof projects.$inferSelect | null> {
    const [row] = await this.db
      .select()
      .from(projects)
      .where(
        and(
          eq(projects.organizationId, organizationId),
          eq(projects.code, code),
          isNull(projects.deletedAt)
        )
      )
      .limit(1);
    return row ?? null;
  }

  async create(
    values: typeof projects.$inferInsert,
    tx?: AppDatabase
  ): Promise<typeof projects.$inferSelect> {
    const executor = tx ?? this.db;
    const [created] = await executor.insert(projects).values(values).returning();
    if (!created) {
      throw new Error('Failed to create project');
    }
    return created;
  }

  async updateOptimistic(
    organizationId: string,
    projectId: string,
    expectedVersion: number,
    patch: Partial<typeof projects.$inferInsert>,
    tx?: AppDatabase
  ): Promise<typeof projects.$inferSelect | null> {
    const executor = tx ?? this.db;
    const [updated] = await executor
      .update(projects)
      .set({
        ...patch,
        version: expectedVersion + 1,
        updatedAt: new Date()
      })
      .where(
        and(
          eq(projects.id, projectId),
          eq(projects.organizationId, organizationId),
          eq(projects.version, expectedVersion),
          isNull(projects.deletedAt)
        )
      )
      .returning();

    return updated ?? null;
  }

  async listMembers(organizationId: string, projectId: string): Promise<ProjectMemberDto[]> {
    const rows = await this.db
      .select({
        member: projectMembers,
        userEmail: users.email,
        userFullName: users.fullName,
        userStatus: users.status
      })
      .from(projectMembers)
      .innerJoin(users, eq(projectMembers.userId, users.id))
      .where(
        and(
          eq(projectMembers.organizationId, organizationId),
          eq(projectMembers.projectId, projectId),
          eq(projectMembers.status, 'ACTIVE'),
          isNull(users.deletedAt)
        )
      )
      .orderBy(asc(projectMembers.addedAt));

    return rows.map((r) => ({
      id: r.member.id,
      organizationId: r.member.organizationId,
      projectId: r.member.projectId,
      userId: r.member.userId,
      userEmail: r.userEmail,
      userFullName: r.userFullName,
      userStatus: r.userStatus,
      role: r.member.role as ProjectMemberRole,
      status: r.member.status as ProjectMemberStatus,
      addedByUserId: r.member.addedByUserId,
      addedAt: r.member.addedAt.toISOString(),
      updatedAt: r.member.updatedAt.toISOString()
    }));
  }

  async listProjectTasks(
    organizationId: string,
    projectId: string,
    query: { status?: TaskStatus; priority?: TaskPriority; q?: string; page: number; limit: number }
  ): Promise<{ items: TaskDto[]; totalElements: number }> {
    const conditions = [
      eq(tasks.organizationId, organizationId),
      eq(tasks.projectId, projectId),
      isNull(tasks.deletedAt)
    ];

    if (query.status) {
      conditions.push(eq(tasks.status, query.status));
    }
    if (query.priority) {
      conditions.push(eq(tasks.priority, query.priority));
    }
    if (query.q && query.q.trim().length > 0) {
      const pattern = `%${query.q.trim()}%`;
      conditions.push(or(ilike(tasks.code, pattern), ilike(tasks.title, pattern))!);
    }

    const whereClause = and(...conditions);
    const offset = (query.page - 1) * query.limit;

    const [countRow, rows] = await Promise.all([
      this.db
        .select({ count: sql<number>`count(*)::int` })
        .from(tasks)
        .where(whereClause),
      this.db
        .select({
          task: tasks,
          assigneeName: users.fullName,
          assigneeEmail: users.email
        })
        .from(tasks)
        .leftJoin(users, eq(tasks.assigneeUserId, users.id))
        .where(whereClause)
        .orderBy(desc(tasks.updatedAt))
        .limit(query.limit)
        .offset(offset)
    ]);

    const taskIds = rows.map((r) => r.task.id);
    const subtaskCounts = new Map<string, number>();
    const commentCounts = new Map<string, number>();

    if (taskIds.length > 0) {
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
    }

    return {
      totalElements: countRow[0]?.count ?? 0,
      items: rows.map((r) => ({
        id: r.task.id,
        organizationId: r.task.organizationId,
        projectId: r.task.projectId,
        departmentId: r.task.departmentId,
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
}
