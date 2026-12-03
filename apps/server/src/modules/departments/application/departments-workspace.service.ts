import { Inject, Injectable } from '@nestjs/common';
import type {
  AgentConfigStatus,
  AgentProfileDto,
  AgentTier,
  DepartmentOverviewDto,
  ProjectDto,
  ProjectPriority,
  ProjectStatus,
  TaskDto,
  TaskPriority,
  TaskStatus
} from '@ch/contracts';
import type { AppDatabase } from '@ch/database';
import {
  agentProfiles,
  departmentMembers,
  projectMembers,
  projects,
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
import { ActivityService } from '../../activity/activity.service.js';
import {
  AuthorizationService,
  type AuthenticatedPrincipal
} from '../../identity-access/index.js';
import { DepartmentsService } from './departments.service.js';

export interface DepartmentMemberDto {
  id: string;
  userId: string;
  email: string;
  fullName: string;
  userStatus: string;
  memberRole: string;
  joinedAt: string;
}

@Injectable()
export class DepartmentsWorkspaceService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: AppDatabase,
    private readonly departmentsService: DepartmentsService,
    private readonly authorizationService: AuthorizationService,
    private readonly activityService: ActivityService
  ) {}

  private async getAccessibleProjectIds(
    principal: AuthenticatedPrincipal,
    departmentId: string
  ): Promise<string[] | null> {
    if (
      this.authorizationService.isOrgAdmin(principal) ||
      principal.departmentScopes.includes(departmentId)
    ) {
      return null; // Full visibility inside this department
    }

    const memberRows = await this.db
      .select({ projectId: projectMembers.projectId })
      .from(projectMembers)
      .where(
        and(
          eq(projectMembers.organizationId, principal.organizationId),
          eq(projectMembers.userId, principal.userId),
          eq(projectMembers.status, 'ACTIVE')
        )
      );
    return memberRows.map((m) => m.projectId);
  }

  async getOverview(
    principal: AuthenticatedPrincipal,
    departmentId: string
  ): Promise<DepartmentOverviewDto> {
    const dept = await this.departmentsService.getById(principal, departmentId);
    const accessibleProjectIds = await this.getAccessibleProjectIds(principal, departmentId);

    let managerName: string | null = null;
    if (dept.managerUserId) {
      const [mgr] = await this.db
        .select({ fullName: users.fullName })
        .from(users)
        .where(eq(users.id, dept.managerUserId))
        .limit(1);
      managerName = mgr?.fullName ?? null;
    }

    const projScopeConds = [
      eq(projects.organizationId, principal.organizationId),
      eq(projects.departmentId, departmentId),
      isNull(projects.deletedAt)
    ];
    const taskScopeConds = [
      eq(tasks.organizationId, principal.organizationId),
      eq(tasks.departmentId, departmentId),
      isNull(tasks.deletedAt)
    ];

    if (accessibleProjectIds !== null) {
      if (accessibleProjectIds.length === 0) {
        projScopeConds.push(sql`1 = 0`);
        taskScopeConds.push(sql`1 = 0`);
      } else {
        projScopeConds.push(inArray(projects.id, accessibleProjectIds));
        taskScopeConds.push(inArray(tasks.projectId, accessibleProjectIds));
      }
    }

    const now = new Date();

    const [[projStats], [taskStats], [memberCount], [agentStats], recentAct] = await Promise.all([
      this.db
        .select({
          projectCount: sql<number>`count(*)::int`,
          activeProjectCount: sql<number>`count(*) filter (where ${projects.status} = 'ACTIVE')::int`
        })
        .from(projects)
        .where(and(...projScopeConds)),
      this.db
        .select({
          totalTasks: sql<number>`count(*)::int`,
          openTasks: sql<number>`count(*) filter (where ${tasks.status} not in ('DONE', 'CANCELLED'))::int`,
          completedTasks: sql<number>`count(*) filter (where ${tasks.status} = 'DONE')::int`,
          overdueTasks: sql<number>`count(*) filter (where ${tasks.dueDate} < ${now} and ${tasks.status} not in ('DONE', 'CANCELLED'))::int`
        })
        .from(tasks)
        .where(and(...taskScopeConds)),
      this.db
        .select({ count: sql<number>`count(*)::int` })
        .from(departmentMembers)
        .innerJoin(users, eq(departmentMembers.userId, users.id))
        .where(and(eq(departmentMembers.departmentId, departmentId), isNull(users.deletedAt))),
      this.db
        .select({
          totalWorkforceCount: sql<number>`count(*)::int`,
          configuredWorkforceCount: sql<number>`count(*) filter (where ${agentProfiles.configStatus} = 'CONFIGURED')::int`
        })
        .from(agentProfiles)
        .where(
          and(
            eq(agentProfiles.organizationId, principal.organizationId),
            eq(agentProfiles.departmentId, departmentId),
            isNull(agentProfiles.deletedAt)
          )
        ),
      this.activityService.list(principal, { page: 1, limit: 10, departmentId })
    ]);

    return {
      departmentId: dept.id,
      departmentCode: dept.code,
      departmentName: dept.name,
      description: dept.description,
      floorNumber: dept.floorNumber,
      isActive: dept.isActive,
      managerUserId: dept.managerUserId,
      managerName,
      projectCount: projStats?.projectCount ?? 0,
      activeProjectCount: projStats?.activeProjectCount ?? 0,
      totalTasks: taskStats?.totalTasks ?? 0,
      openTasks: taskStats?.openTasks ?? 0,
      completedTasks: taskStats?.completedTasks ?? 0,
      overdueTasks: taskStats?.overdueTasks ?? 0,
      humanMemberCount: memberCount?.count ?? 0,
      configuredWorkforceCount: agentStats?.configuredWorkforceCount ?? 0,
      totalWorkforceCount: agentStats?.totalWorkforceCount ?? 0,
      recentActivities: recentAct.items
    };
  }

  async listProjects(
    principal: AuthenticatedPrincipal,
    departmentId: string,
    query: { page: number; limit: number; status?: ProjectStatus; q?: string }
  ): Promise<{ items: ProjectDto[]; totalElements: number }> {
    const dept = await this.departmentsService.getById(principal, departmentId);
    const accessibleProjectIds = await this.getAccessibleProjectIds(principal, departmentId);
    if (accessibleProjectIds !== null && accessibleProjectIds.length === 0) {
      return { items: [], totalElements: 0 };
    }

    const conditions = [
      eq(projects.organizationId, principal.organizationId),
      eq(projects.departmentId, departmentId),
      isNull(projects.deletedAt)
    ];
    if (accessibleProjectIds !== null) {
      conditions.push(inArray(projects.id, accessibleProjectIds));
    }
    if (query.status) {
      conditions.push(eq(projects.status, query.status));
    }
    if (query.q && query.q.trim().length > 0) {
      const pattern = `%${query.q.trim()}%`;
      conditions.push(or(ilike(projects.code, pattern), ilike(projects.name, pattern))!);
    }

    const whereClause = and(...conditions);
    const offset = (query.page - 1) * query.limit;

    const [countRow, rows] = await Promise.all([
      this.db.select({ count: sql<number>`count(*)::int` }).from(projects).where(whereClause),
      this.db
        .select({ project: projects, ownerName: users.fullName })
        .from(projects)
        .leftJoin(users, eq(projects.ownerUserId, users.id))
        .where(whereClause)
        .orderBy(desc(projects.updatedAt))
        .limit(query.limit)
        .offset(offset)
    ]);

    return {
      totalElements: countRow[0]?.count ?? 0,
      items: rows.map((r) => ({
        id: r.project.id,
        organizationId: r.project.organizationId,
        departmentId: r.project.departmentId,
        departmentCode: dept.code,
        departmentName: dept.name,
        code: r.project.code,
        name: r.project.name,
        summary: r.project.summary,
        description: r.project.description,
        ownerUserId: r.project.ownerUserId,
        ownerName: r.ownerName,
        managerUserId: r.project.managerUserId,
        status: r.project.status as ProjectStatus,
        priority: r.project.priority as ProjectPriority,
        startDate: r.project.startDate ? r.project.startDate.toISOString() : null,
        dueDate: r.project.dueDate ? r.project.dueDate.toISOString() : null,
        completedAt: r.project.completedAt ? r.project.completedAt.toISOString() : null,
        createdByUserId: r.project.createdByUserId,
        updatedByUserId: r.project.updatedByUserId,
        version: r.project.version,
        createdAt: r.project.createdAt.toISOString(),
        updatedAt: r.project.updatedAt.toISOString()
      }))
    };
  }

  async listTasks(
    principal: AuthenticatedPrincipal,
    departmentId: string,
    query: { page: number; limit: number; status?: TaskStatus; priority?: TaskPriority; q?: string }
  ): Promise<{ items: TaskDto[]; totalElements: number }> {
    const dept = await this.departmentsService.getById(principal, departmentId);
    const accessibleProjectIds = await this.getAccessibleProjectIds(principal, departmentId);
    if (accessibleProjectIds !== null && accessibleProjectIds.length === 0) {
      return { items: [], totalElements: 0 };
    }

    const conditions = [
      eq(tasks.organizationId, principal.organizationId),
      eq(tasks.departmentId, departmentId),
      isNull(tasks.deletedAt)
    ];
    if (accessibleProjectIds !== null) {
      conditions.push(inArray(tasks.projectId, accessibleProjectIds));
    }
    if (query.status) conditions.push(eq(tasks.status, query.status));
    if (query.priority) conditions.push(eq(tasks.priority, query.priority));
    if (query.q && query.q.trim().length > 0) {
      const pattern = `%${query.q.trim()}%`;
      conditions.push(or(ilike(tasks.code, pattern), ilike(tasks.title, pattern))!);
    }

    const whereClause = and(...conditions);
    const offset = (query.page - 1) * query.limit;

    const [countRow, rows] = await Promise.all([
      this.db.select({ count: sql<number>`count(*)::int` }).from(tasks).where(whereClause),
      this.db
        .select({
          task: tasks,
          projectCode: projects.code,
          projectName: projects.name,
          assigneeName: users.fullName,
          assigneeEmail: users.email
        })
        .from(tasks)
        .innerJoin(projects, eq(tasks.projectId, projects.id))
        .leftJoin(users, eq(tasks.assigneeUserId, users.id))
        .where(whereClause)
        .orderBy(desc(tasks.updatedAt))
        .limit(query.limit)
        .offset(offset)
    ]);

    return {
      totalElements: countRow[0]?.count ?? 0,
      items: rows.map((r) => ({
        id: r.task.id,
        organizationId: r.task.organizationId,
        projectId: r.task.projectId,
        projectCode: r.projectCode,
        projectName: r.projectName,
        departmentId: r.task.departmentId,
        departmentCode: dept.code,
        departmentName: dept.name,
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
        createdAt: r.task.createdAt.toISOString(),
        updatedAt: r.task.updatedAt.toISOString()
      }))
    };
  }

  async listMembers(
    principal: AuthenticatedPrincipal,
    departmentId: string
  ): Promise<DepartmentMemberDto[]> {
    await this.departmentsService.getById(principal, departmentId);

    const rows = await this.db
      .select({
        id: departmentMembers.id,
        userId: users.id,
        email: users.email,
        fullName: users.fullName,
        userStatus: users.status,
        memberRole: departmentMembers.memberRole,
        joinedAt: departmentMembers.joinedAt
      })
      .from(departmentMembers)
      .innerJoin(users, eq(departmentMembers.userId, users.id))
      .where(
        and(
          eq(departmentMembers.departmentId, departmentId),
          eq(users.organizationId, principal.organizationId),
          isNull(users.deletedAt)
        )
      )
      .orderBy(asc(departmentMembers.joinedAt));

    return rows.map((r) => ({
      id: r.id,
      userId: r.userId,
      email: r.email,
      fullName: r.fullName,
      userStatus: r.userStatus,
      memberRole: r.memberRole,
      joinedAt: r.joinedAt.toISOString()
    }));
  }

  async listWorkforce(
    principal: AuthenticatedPrincipal,
    departmentId: string
  ): Promise<AgentProfileDto[]> {
    const dept = await this.departmentsService.getById(principal, departmentId);

    const rows = await this.db
      .select()
      .from(agentProfiles)
      .where(
        and(
          eq(agentProfiles.organizationId, principal.organizationId),
          eq(agentProfiles.departmentId, departmentId),
          isNull(agentProfiles.deletedAt)
        )
      )
      .orderBy(asc(agentProfiles.agentTier), asc(agentProfiles.code));

    return rows.map((row) => ({
      id: row.id,
      organizationId: row.organizationId,
      departmentId: row.departmentId,
      departmentCode: dept.code,
      departmentName: dept.name,
      code: row.code,
      name: row.name,
      avatarRef: row.avatarRef,
      jobTitle: row.jobTitle,
      agentTier: row.agentTier as AgentTier,
      description: row.description,
      responsibilities: row.responsibilities,
      configStatus: row.configStatus as AgentConfigStatus,
      systemInstructionRef: row.systemInstructionRef,
      modelPolicyRef: row.modelPolicyRef,
      toolConfigRef: row.toolConfigRef,
      knowledgeScopeRef: row.knowledgeScopeRef,
      inputSchema: row.inputSchema,
      outputSchema: row.outputSchema,
      currentVersion: row.currentVersion,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString()
    }));
  }
}
