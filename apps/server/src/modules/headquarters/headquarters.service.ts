import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException
} from '@nestjs/common';
import type {
  HeadquartersDepartmentInspectorDto,
  HeadquartersDepartmentSummaryDto,
  HeadquartersExecutiveAgentDto,
  HeadquartersExecutiveHumanDto,
  HeadquartersFloorDto,
  HeadquartersInfrastructureSummaryDto,
  HeadquartersOverviewDto
} from '@ch/contracts';
import type { AppDatabase } from '@ch/database';
import {
  agentProfiles,
  departmentMembers,
  departments,
  organizations,
  projectMembers,
  projects,
  roles,
  tasks,
  userRoleAssignments,
  users
} from '@ch/database/schema';
import {
  and,
  asc,
  eq,
  inArray,
  isNull,
  or,
  sql
} from 'drizzle-orm';
import { DRIZZLE_DB } from '../../infrastructure/database/database.module.js';
import { ActivityService } from '../activity/activity.service.js';
import { DepartmentsWorkspaceService } from '../departments/application/departments-workspace.service.js';
import { HealthService } from '../health/health.service.js';
import {
  AuthorizationService,
  type AuthenticatedPrincipal
} from '../identity-access/index.js';
import {
  EXECUTIVE_FLOOR_NUMBER,
  INFRASTRUCTURE_BASEMENT_FLOOR_NUMBER,
  buildHeadquartersFloorStack,
  deriveDepartmentOperationalStatus
} from './domain/headquarters-rules.js';

@Injectable()
export class HeadquartersService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: AppDatabase,
    private readonly authorizationService: AuthorizationService,
    private readonly healthService: HealthService,
    private readonly departmentsWorkspaceService: DepartmentsWorkspaceService,
    private readonly activityService: ActivityService
  ) {}

  private async getAccessibleMemberProjectIds(
    principal: AuthenticatedPrincipal
  ): Promise<string[]> {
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

  private async buildDepartmentSummaries(
    principal: AuthenticatedPrincipal,
    filterDepartmentId?: string
  ): Promise<HeadquartersDepartmentSummaryDto[]> {
    const isOrgAdmin = this.authorizationService.isOrgAdmin(principal);
    const hasScopedDepts = !isOrgAdmin && principal.departmentScopes.length > 0;
    const memberProjectIds = isOrgAdmin
      ? []
      : await this.getAccessibleMemberProjectIds(principal);

    const deptConds = [
      eq(departments.organizationId, principal.organizationId),
      eq(departments.isActive, true),
      isNull(departments.deletedAt)
    ];
    if (filterDepartmentId) {
      deptConds.push(eq(departments.id, filterDepartmentId));
    } else if (hasScopedDepts) {
      deptConds.push(inArray(departments.id, principal.departmentScopes));
    }

    const deptRows = await this.db
      .select({
        dept: departments,
        managerName: users.fullName
      })
      .from(departments)
      .leftJoin(users, eq(departments.managerUserId, users.id))
      .where(and(...deptConds))
      .orderBy(asc(departments.displayOrder), asc(departments.code));

    if (deptRows.length === 0) {
      return [];
    }

    const deptIds = deptRows.map((d) => d.dept.id);
    const now = new Date();

    const projectScopeConds = [
      eq(projects.organizationId, principal.organizationId),
      inArray(projects.departmentId, deptIds),
      isNull(projects.deletedAt)
    ];
    const taskScopeConds = [
      eq(tasks.organizationId, principal.organizationId),
      inArray(tasks.departmentId, deptIds),
      isNull(tasks.deletedAt)
    ];

    if (!isOrgAdmin) {
      const projBranches = [];
      const taskBranches = [];
      if (principal.departmentScopes.length > 0) {
        projBranches.push(inArray(projects.departmentId, principal.departmentScopes));
        taskBranches.push(inArray(tasks.departmentId, principal.departmentScopes));
      }
      if (memberProjectIds.length > 0) {
        projBranches.push(inArray(projects.id, memberProjectIds));
        taskBranches.push(inArray(tasks.projectId, memberProjectIds));
      }

      if (projBranches.length === 0) {
        projectScopeConds.push(sql`1 = 0`);
        taskScopeConds.push(sql`1 = 0`);
      } else {
        projectScopeConds.push(or(...projBranches)!);
        taskScopeConds.push(or(...taskBranches)!);
      }
    }

    const [projStats, taskStats, humanMemberStats, agentStats] = await Promise.all([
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
          backlogTasks: sql<number>`count(*) filter (where ${tasks.status} = 'BACKLOG')::int`,
          todoTasks: sql<number>`count(*) filter (where ${tasks.status} = 'TODO')::int`,
          inProgressTasks: sql<number>`count(*) filter (where ${tasks.status} = 'IN_PROGRESS')::int`,
          inReviewTasks: sql<number>`count(*) filter (where ${tasks.status} = 'IN_REVIEW')::int`,
          blockedTasks: sql<number>`count(*) filter (where ${tasks.status} = 'BLOCKED')::int`,
          completedTasks: sql<number>`count(*) filter (where ${tasks.status} = 'DONE')::int`,
          cancelledTasks: sql<number>`count(*) filter (where ${tasks.status} = 'CANCELLED')::int`,
          overdueTasks: sql<number>`count(*) filter (where ${tasks.dueDate} < ${now} and ${tasks.status} not in ('DONE', 'CANCELLED'))::int`
        })
        .from(tasks)
        .where(and(...taskScopeConds))
        .groupBy(tasks.departmentId),
      this.db
        .select({
          departmentId: departmentMembers.departmentId,
          memberCount: sql<number>`count(*)::int`
        })
        .from(departmentMembers)
        .innerJoin(users, eq(departmentMembers.userId, users.id))
        .where(
          and(
            inArray(departmentMembers.departmentId, deptIds),
            eq(users.organizationId, principal.organizationId),
            isNull(users.deletedAt)
          )
        )
        .groupBy(departmentMembers.departmentId),
      this.db
        .select({
          departmentId: agentProfiles.departmentId,
          totalWorkforceCount: sql<number>`count(*)::int`,
          configuredWorkforceCount: sql<number>`count(*) filter (where ${agentProfiles.configStatus} = 'CONFIGURED')::int`,
          draftWorkforceCount: sql<number>`count(*) filter (where ${agentProfiles.configStatus} = 'DRAFT')::int`,
          disabledWorkforceCount: sql<number>`count(*) filter (where ${agentProfiles.configStatus} = 'DISABLED')::int`
        })
        .from(agentProfiles)
        .where(
          and(
            eq(agentProfiles.organizationId, principal.organizationId),
            inArray(agentProfiles.departmentId, deptIds),
            isNull(agentProfiles.deletedAt)
          )
        )
        .groupBy(agentProfiles.departmentId)
    ]);

    const projMap = new Map(projStats.map((r) => [r.departmentId, r]));
    const taskMap = new Map(taskStats.map((r) => [r.departmentId, r]));
    const memberMap = new Map(humanMemberStats.map((r) => [r.departmentId, r.memberCount]));
    const agentMap = new Map(
      agentStats
        .filter((r) => r.departmentId !== null)
        .map((r) => [r.departmentId!, r])
    );

    return deptRows.map(({ dept, managerName }) => {
      const p = projMap.get(dept.id);
      const t = taskMap.get(dept.id);
      const a = agentMap.get(dept.id);

      const totalTasks = t?.totalTasks ?? 0;
      const backlogTasks = t?.backlogTasks ?? 0;
      const todoTasks = t?.todoTasks ?? 0;
      const inProgressTasks = t?.inProgressTasks ?? 0;
      const inReviewTasks = t?.inReviewTasks ?? 0;
      const blockedTasks = t?.blockedTasks ?? 0;
      const overdueTasks = t?.overdueTasks ?? 0;
      const completedTasks = t?.completedTasks ?? 0;
      const cancelledTasks = t?.cancelledTasks ?? 0;
      const openTasks = Math.max(0, totalTasks - completedTasks - cancelledTasks);

      const operationalStatus = deriveDepartmentOperationalStatus({
        overdueTasks,
        blockedTasks,
        inProgressTasks,
        inReviewTasks,
        backlogTasks,
        todoTasks
      });

      return {
        departmentId: dept.id,
        departmentCode: dept.code,
        departmentName: dept.name,
        description: dept.description,
        floorNumber: dept.floorNumber,
        displayOrder: dept.displayOrder,
        isActive: dept.isActive,
        managerUserId: dept.managerUserId,
        managerName,
        projectCount: p?.projectCount ?? 0,
        activeProjectCount: p?.activeProjectCount ?? 0,
        totalTasks,
        openTasks,
        backlogTasks,
        todoTasks,
        inProgressTasks,
        inReviewTasks,
        blockedTasks,
        overdueTasks,
        completedTasks,
        humanMemberCount: memberMap.get(dept.id) ?? 0,
        totalWorkforceCount: a?.totalWorkforceCount ?? 0,
        configuredWorkforceCount: a?.configuredWorkforceCount ?? 0,
        draftWorkforceCount: a?.draftWorkforceCount ?? 0,
        disabledWorkforceCount: a?.disabledWorkforceCount ?? 0,
        operationalStatus
      };
    });
  }

  private async getInfrastructureSummary(
    principal: AuthenticatedPrincipal
  ): Promise<HeadquartersInfrastructureSummaryDto> {
    const isAuthorized = this.authorizationService.isOrgAdmin(principal);
    if (!isAuthorized) {
      return {
        authorized: false,
        floorNumber: 0,
        floorLabel: 'B1',
        title: 'Infrastructure Center',
        apiStatus: null,
        uptimeSeconds: null,
        postgres: null,
        valkey: null,
        storage: null,
        futurePhasesNote: 'Detailed telemetry restricted to authorized corporate administrators.'
      };
    }

    const sys = await this.healthService.getSystemHealth();
    return {
      authorized: true,
      floorNumber: 0,
      floorLabel: 'B1',
      title: 'Infrastructure Center',
      apiStatus: sys.status === 'error' ? 'down' : sys.status === 'ok' ? 'up' : 'degraded',
      uptimeSeconds: sys.uptimeSeconds,
      postgres: {
        status: sys.dependencies.postgres.status,
        latencyMs: sys.dependencies.postgres.latencyMs,
        pgvectorEnabled: sys.dependencies.postgres.pgvectorEnabled
      },
      valkey: {
        status: sys.dependencies.valkey.status,
        latencyMs: sys.dependencies.valkey.latencyMs
      },
      storage: {
        status: sys.dependencies.storage.status === 'up' ? 'up' : 'down'
      },
      futurePhasesNote:
        'Temporal Orchestration and AI Execution Runtime remain deferred to Phase 2+.'
    };
  }

  async getOverview(principal: AuthenticatedPrincipal): Promise<HeadquartersOverviewDto> {
    const [orgRow] = await this.db
      .select()
      .from(organizations)
      .where(and(eq(organizations.id, principal.organizationId), isNull(organizations.deletedAt)))
      .limit(1);

    if (!orgRow) {
      throw new NotFoundException('Organization not found');
    }

    const [deptSummaries, execHumanRows, agentRows, infrastructure] = await Promise.all([
      this.buildDepartmentSummaries(principal),
      this.db
        .select({
          userId: users.id,
          fullName: users.fullName,
          roleCode: roles.code
        })
        .from(users)
        .innerJoin(userRoleAssignments, eq(users.id, userRoleAssignments.userId))
        .innerJoin(roles, eq(userRoleAssignments.roleId, roles.id))
        .where(
          and(
            eq(users.organizationId, principal.organizationId),
            eq(users.status, 'ACTIVE'),
            isNull(users.deletedAt),
            inArray(roles.code, ['COMPANY_OWNER', 'ORGANIZATION_ADMIN'])
          )
        ),
      this.db
        .select({
          id: agentProfiles.id,
          code: agentProfiles.code,
          name: agentProfiles.name,
          jobTitle: agentProfiles.jobTitle,
          agentTier: agentProfiles.agentTier,
          configStatus: agentProfiles.configStatus,
          departmentId: agentProfiles.departmentId,
          departmentName: departments.name
        })
        .from(agentProfiles)
        .leftJoin(departments, eq(agentProfiles.departmentId, departments.id))
        .where(
          and(
            eq(agentProfiles.organizationId, principal.organizationId),
            isNull(agentProfiles.deletedAt)
          )
        )
        .orderBy(asc(agentProfiles.agentTier), asc(agentProfiles.code)),
      this.getInfrastructureSummary(principal)
    ]);

    const humanExecMap = new Map<string, HeadquartersExecutiveHumanDto>();
    for (const row of execHumanRows) {
      const existing = humanExecMap.get(row.userId);
      if (existing) {
        if (!existing.roleCodes.includes(row.roleCode)) {
          existing.roleCodes.push(row.roleCode);
        }
      } else {
        humanExecMap.set(row.userId, {
          userId: row.userId,
          fullName: row.fullName,
          roleCodes: [row.roleCode]
        });
      }
    }

    const execAgents: HeadquartersExecutiveAgentDto[] = [];
    let supervisorAgentsCount = 0;
    let totalConfiguredAgents = 0;

    for (const agent of agentRows) {
      if (agent.configStatus === 'CONFIGURED') {
        totalConfiguredAgents += 1;
      }
      if (agent.agentTier === 'EXECUTIVE' || agent.departmentId === null) {
        execAgents.push({
          id: agent.id,
          code: agent.code,
          name: agent.name,
          jobTitle: agent.jobTitle,
          agentTier: agent.agentTier as HeadquartersExecutiveAgentDto['agentTier'],
          configStatus: agent.configStatus as HeadquartersExecutiveAgentDto['configStatus'],
          departmentId: agent.departmentId,
          departmentName: agent.departmentName
        });
      } else if (agent.agentTier === 'MANAGER') {
        supervisorAgentsCount += 1;
      }
    }

    const floors = buildHeadquartersFloorStack(deptSummaries);

    const totals = deptSummaries.reduce(
      (acc, d) => ({
        departmentCount: acc.departmentCount + 1,
        projectCount: acc.projectCount + d.projectCount,
        openTasks: acc.openTasks + d.openTasks,
        overdueTasks: acc.overdueTasks + d.overdueTasks,
        configuredAgentsCount: totalConfiguredAgents
      }),
      {
        departmentCount: 0,
        projectCount: 0,
        openTasks: 0,
        overdueTasks: 0,
        configuredAgentsCount: totalConfiguredAgents
      }
    );

    return {
      organization: {
        id: orgRow.id,
        code: orgRow.code,
        name: orgRow.name,
        timezone: orgRow.timezone,
        locale: orgRow.locale
      },
      floors,
      executiveZone: {
        floorNumber: EXECUTIVE_FLOOR_NUMBER,
        title: 'Executive Management',
        description:
          'Human corporate governance and static AI Executive blueprint configurations (no autonomous execution active).',
        humanExecutives: Array.from(humanExecMap.values()),
        executiveAgents: execAgents,
        supervisorAgentsCount
      },
      infrastructure,
      totals,
      lastUpdatedAt: new Date().toISOString()
    };
  }

  async getFloor(
    principal: AuthenticatedPrincipal,
    floorNumber: number
  ): Promise<HeadquartersFloorDto> {
    if (floorNumber < INFRASTRUCTURE_BASEMENT_FLOOR_NUMBER || floorNumber > 50) {
      throw new NotFoundException(`Floor ${floorNumber} does not exist in this building.`);
    }

    const overview = await this.getOverview(principal);
    const floor = overview.floors.find((f) => f.floorNumber === floorNumber);
    if (!floor) {
      throw new NotFoundException(`Floor ${floorNumber} not found or outside authorized scope.`);
    }

    // Check if an active department on this floor exists in the org, but is outside scoped manager's access
    if (
      !this.authorizationService.isOrgAdmin(principal) &&
      principal.departmentScopes.length > 0 &&
      floorNumber !== EXECUTIVE_FLOOR_NUMBER &&
      floorNumber !== INFRASTRUCTURE_BASEMENT_FLOOR_NUMBER &&
      floor.departments.length === 0
    ) {
      const [otherDept] = await this.db
        .select({ id: departments.id })
        .from(departments)
        .where(
          and(
            eq(departments.organizationId, principal.organizationId),
            eq(departments.floorNumber, floorNumber),
            eq(departments.isActive, true),
            isNull(departments.deletedAt)
          )
        )
        .limit(1);
      if (otherDept) {
        throw new ForbiddenException({
          code: 'DEPARTMENT_SCOPE_FORBIDDEN',
          message: 'Access denied outside your assigned department scope.'
        });
      }
    }

    return floor;
  }

  async getDepartmentSummary(
    principal: AuthenticatedPrincipal,
    departmentId: string
  ): Promise<HeadquartersDepartmentInspectorDto> {
    const [rawDept] = await this.db
      .select({ id: departments.id, isActive: departments.isActive })
      .from(departments)
      .where(
        and(
          eq(departments.id, departmentId),
          eq(departments.organizationId, principal.organizationId),
          isNull(departments.deletedAt)
        )
      )
      .limit(1);

    if (!rawDept || !rawDept.isActive) {
      throw new NotFoundException('Active department not found');
    }

    this.authorizationService.assertDepartmentAccess(principal, departmentId);

    const [summaries, humanMembers, workforceAgents, recentAct] = await Promise.all([
      this.buildDepartmentSummaries(principal, departmentId),
      this.departmentsWorkspaceService.listMembers(principal, departmentId),
      this.departmentsWorkspaceService.listWorkforce(principal, departmentId),
      this.activityService.list(principal, { page: 1, limit: 8, departmentId })
    ]);

    const summary = summaries[0];
    if (!summary) {
      throw new NotFoundException('Department summary not found');
    }

    return {
      summary,
      humanMembers: humanMembers.map((m) => ({
        id: m.id,
        userId: m.userId,
        fullName: m.fullName,
        email: m.email,
        memberRole: m.memberRole
      })),
      workforceAgents,
      recentActivities: recentAct.items,
      lastUpdatedAt: new Date().toISOString()
    };
  }
}
