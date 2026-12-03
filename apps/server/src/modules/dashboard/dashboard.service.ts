import { Inject, Injectable } from '@nestjs/common';
import type {
  DashboardOverviewDto,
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
  departments,
  projectMembers,
  projects,
  tasks,
  users
} from '@ch/database/schema';
import {
  and,
  desc,
  eq,
  inArray,
  isNull,
  or,
  sql
} from 'drizzle-orm';
import { DRIZZLE_DB } from '../../infrastructure/database/database.module.js';
import { ActivityService } from '../activity/activity.service.js';
import {
  AuthorizationService,
  type AuthenticatedPrincipal
} from '../identity-access/index.js';
import { NotificationsService } from '../notifications/notifications.service.js';

@Injectable()
export class DashboardService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: AppDatabase,
    private readonly authorizationService: AuthorizationService,
    private readonly activityService: ActivityService,
    private readonly notificationsService: NotificationsService
  ) {}

  async getOverview(principal: AuthenticatedPrincipal): Promise<DashboardOverviewDto> {
    const isOrgAdmin = this.authorizationService.isOrgAdmin(principal);
    let memberProjectIds: string[] = [];
    if (!isOrgAdmin) {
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
      memberProjectIds = memberRows.map((m) => m.projectId);
    }

    const restrictToScopes = !isOrgAdmin;
    const projectScopeConds = [
      eq(projects.organizationId, principal.organizationId),
      isNull(projects.deletedAt)
    ];
    const taskScopeConds = [
      eq(tasks.organizationId, principal.organizationId),
      isNull(tasks.deletedAt)
    ];

    if (restrictToScopes) {
      const pBranches = [];
      const tBranches = [];
      if (principal.departmentScopes.length > 0) {
        pBranches.push(inArray(projects.departmentId, principal.departmentScopes));
        tBranches.push(inArray(tasks.departmentId, principal.departmentScopes));
      }
      if (memberProjectIds.length > 0) {
        pBranches.push(inArray(projects.id, memberProjectIds));
        tBranches.push(inArray(tasks.projectId, memberProjectIds));
      }

      if (pBranches.length === 0) {
        projectScopeConds.push(sql`1 = 0`);
        taskScopeConds.push(sql`1 = 0`);
      } else {
        projectScopeConds.push(or(...pBranches)!);
        taskScopeConds.push(or(...tBranches)!);
      }
    }

    const now = new Date();

    const [
      projectStatusRows,
      taskStatusRows,
      [overdueRow],
      deptRows,
      deptProjStats,
      deptTaskStats,
      deptAgentStats,
      recentProjRows,
      recentTaskRows,
      recentAct,
      unreadCount
    ] = await Promise.all([
      this.db
        .select({
          status: projects.status,
          count: sql<number>`count(*)::int`
        })
        .from(projects)
        .where(and(...projectScopeConds))
        .groupBy(projects.status),
      this.db
        .select({
          status: tasks.status,
          count: sql<number>`count(*)::int`
        })
        .from(tasks)
        .where(and(...taskScopeConds))
        .groupBy(tasks.status),
      this.db
        .select({
          overdueTasks: sql<number>`count(*) filter (where ${tasks.dueDate} < ${now} and ${tasks.status} not in ('DONE', 'CANCELLED'))::int`
        })
        .from(tasks)
        .where(and(...taskScopeConds)),
      this.db
        .select()
        .from(departments)
        .where(
          and(
            eq(departments.organizationId, principal.organizationId),
            eq(departments.isActive, true),
            isNull(departments.deletedAt),
            ...(restrictToScopes && principal.departmentScopes.length > 0
              ? [inArray(departments.id, principal.departmentScopes)]
              : [])
          )
        )
        .orderBy(desc(departments.floorNumber)),
      this.db
        .select({
          departmentId: projects.departmentId,
          projectCount: sql<number>`count(*)::int`,
          activeProjectCount: sql<number>`count(*) filter (where ${projects.status} = 'ACTIVE')::int`
        })
        .from(projects)
        .where(and(...projectScopeConds))
        .groupBy(projects.departmentId),
      this.db
        .select({
          departmentId: tasks.departmentId,
          totalTasks: sql<number>`count(*)::int`,
          openTasks: sql<number>`count(*) filter (where ${tasks.status} not in ('DONE', 'CANCELLED'))::int`,
          overdueTasks: sql<number>`count(*) filter (where ${tasks.dueDate} < ${now} and ${tasks.status} not in ('DONE', 'CANCELLED'))::int`,
          completedTasks: sql<number>`count(*) filter (where ${tasks.status} = 'DONE')::int`
        })
        .from(tasks)
        .where(and(...taskScopeConds))
        .groupBy(tasks.departmentId),
      this.db
        .select({
          departmentId: agentProfiles.departmentId,
          configuredAgentCount: sql<number>`count(*) filter (where ${agentProfiles.configStatus} = 'CONFIGURED')::int`
        })
        .from(agentProfiles)
        .where(
          and(
            eq(agentProfiles.organizationId, principal.organizationId),
            isNull(agentProfiles.deletedAt)
          )
        )
        .groupBy(agentProfiles.departmentId),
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
        .where(and(...projectScopeConds))
        .orderBy(desc(projects.updatedAt))
        .limit(5),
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
        .where(and(...taskScopeConds))
        .orderBy(desc(tasks.updatedAt))
        .limit(8),
      this.activityService.list(principal, { page: 1, limit: 10 }),
      this.notificationsService.getUnreadCount(principal)
    ]);

    const projectByStatus: Record<string, number> = {
      DRAFT: 0,
      ACTIVE: 0,
      ON_HOLD: 0,
      COMPLETED: 0,
      ARCHIVED: 0
    };
    let totalProjects = 0;
    for (const row of projectStatusRows) {
      projectByStatus[row.status] = row.count;
      totalProjects += row.count;
    }

    const taskByStatus: Record<string, number> = {
      BACKLOG: 0,
      TODO: 0,
      IN_PROGRESS: 0,
      BLOCKED: 0,
      IN_REVIEW: 0,
      DONE: 0,
      CANCELLED: 0
    };
    let totalTasks = 0;
    for (const row of taskStatusRows) {
      taskByStatus[row.status] = row.count;
      totalTasks += row.count;
    }

    const completedTasks = taskByStatus.DONE ?? 0;
    const cancelledTasks = taskByStatus.CANCELLED ?? 0;
    const openTasks = Math.max(0, totalTasks - completedTasks - cancelledTasks);

    const projDeptMap = new Map(deptProjStats.map((r) => [r.departmentId, r]));
    const taskDeptMap = new Map(deptTaskStats.map((r) => [r.departmentId, r]));
    const agentDeptMap = new Map(
      deptAgentStats
        .filter((r) => r.departmentId !== null)
        .map((r) => [r.departmentId!, r.configuredAgentCount])
    );

    const departmentWorkload = deptRows.map((d) => {
      const pStats = projDeptMap.get(d.id);
      const tStats = taskDeptMap.get(d.id);
      return {
        departmentId: d.id,
        departmentCode: d.code,
        departmentName: d.name,
        floorNumber: d.floorNumber,
        projectCount: pStats?.projectCount ?? 0,
        activeProjectCount: pStats?.activeProjectCount ?? 0,
        totalTasks: tStats?.totalTasks ?? 0,
        openTasks: tStats?.openTasks ?? 0,
        overdueTasks: tStats?.overdueTasks ?? 0,
        completedTasks: tStats?.completedTasks ?? 0,
        configuredAgentCount: agentDeptMap.get(d.id) ?? 0
      };
    });

    const recentProjects: ProjectDto[] = recentProjRows.map((r) => ({
      id: r.project.id,
      organizationId: r.project.organizationId,
      departmentId: r.project.departmentId,
      departmentCode: r.departmentCode,
      departmentName: r.departmentName,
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
    }));

    const recentTasks: TaskDto[] = recentTaskRows.map((r) => ({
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
      createdAt: r.task.createdAt.toISOString(),
      updatedAt: r.task.updatedAt.toISOString()
    }));

    return {
      projectSummary: {
        totalProjects,
        activeProjects: projectByStatus.ACTIVE ?? 0,
        onHoldProjects: projectByStatus.ON_HOLD ?? 0,
        completedProjects: projectByStatus.COMPLETED ?? 0,
        byStatus: projectByStatus
      },
      taskSummary: {
        totalTasks,
        openTasks,
        inProgressTasks: taskByStatus.IN_PROGRESS ?? 0,
        blockedTasks: taskByStatus.BLOCKED ?? 0,
        overdueTasks: overdueRow?.overdueTasks ?? 0,
        completedTasks,
        byStatus: taskByStatus
      },
      unreadNotificationCount: unreadCount.unreadCount,
      departmentWorkload,
      recentProjects,
      recentTasks,
      recentActivities: recentAct.items
    };
  }
}
