import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException
} from '@nestjs/common';
import type { ProjectMemberRole } from '@ch/contracts';
import type { AppDatabase } from '@ch/database';
import {
  agentProfiles,
  projectMembers,
  projects,
  users
} from '@ch/database/schema';
import { and, eq, isNull } from 'drizzle-orm';
import { DRIZZLE_DB } from '../../../infrastructure/database/database.module.js';
import {
  AuthorizationService,
  type AuthenticatedPrincipal
} from '../../identity-access/index.js';
import {
  canContributeToProject,
  canManageProjectMembers
} from '../domain/project-rules.js';

export interface ProjectContextAccess {
  projectId: string;
  organizationId: string;
  departmentId: string;
  ownerUserId: string;
  managerUserId: string | null;
  status: string;
  code: string;
  name: string;
  version: number;
  memberRole: ProjectMemberRole | null;
}

@Injectable()
export class ProjectAccessService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: AppDatabase,
    private readonly authorizationService: AuthorizationService
  ) {}

  async getProjectContext(
    principal: AuthenticatedPrincipal,
    projectId: string
  ): Promise<ProjectContextAccess> {
    const [proj] = await this.db
      .select()
      .from(projects)
      .where(
        and(
          eq(projects.id, projectId),
          eq(projects.organizationId, principal.organizationId),
          isNull(projects.deletedAt)
        )
      )
      .limit(1);

    if (!proj) {
      throw new NotFoundException('Project not found');
    }

    const [membership] = await this.db
      .select({ role: projectMembers.role })
      .from(projectMembers)
      .where(
        and(
          eq(projectMembers.organizationId, principal.organizationId),
          eq(projectMembers.projectId, proj.id),
          eq(projectMembers.userId, principal.userId),
          eq(projectMembers.status, 'ACTIVE')
        )
      )
      .limit(1);

    return {
      projectId: proj.id,
      organizationId: proj.organizationId,
      departmentId: proj.departmentId,
      ownerUserId: proj.ownerUserId,
      managerUserId: proj.managerUserId,
      status: proj.status,
      code: proj.code,
      name: proj.name,
      version: proj.version,
      memberRole: (membership?.role as ProjectMemberRole) ?? null
    };
  }

  async assertReadAccess(
    principal: AuthenticatedPrincipal,
    projectId: string
  ): Promise<ProjectContextAccess> {
    const ctx = await this.getProjectContext(principal, projectId);
    if (this.authorizationService.isOrgAdmin(principal)) {
      return ctx;
    }

    const inDeptScope = principal.departmentScopes.includes(ctx.departmentId);
    if (!inDeptScope && !ctx.memberRole) {
      throw new ForbiddenException({
        code: 'PROJECT_ACCESS_FORBIDDEN',
        message: 'You are not a member of this project or its department scope.'
      });
    }

    return ctx;
  }

  async assertContributeAccess(
    principal: AuthenticatedPrincipal,
    projectId: string
  ): Promise<ProjectContextAccess> {
    const ctx = await this.assertReadAccess(principal, projectId);
    if (this.authorizationService.isOrgAdmin(principal)) {
      return ctx;
    }

    if (principal.roles.includes('DEPARTMENT_MANAGER') && principal.departmentScopes.includes(ctx.departmentId)) {
      return ctx;
    }

    if (!ctx.memberRole || !canContributeToProject(ctx.memberRole)) {
      throw new ForbiddenException({
        code: 'PROJECT_WRITE_FORBIDDEN',
        message: 'Read-only project viewers cannot modify tasks or upload deliverables.'
      });
    }

    return ctx;
  }

  async assertManageAccess(
    principal: AuthenticatedPrincipal,
    projectId: string
  ): Promise<ProjectContextAccess> {
    const ctx = await this.assertReadAccess(principal, projectId);
    if (this.authorizationService.isOrgAdmin(principal)) {
      return ctx;
    }

    if (
      principal.roles.includes('DEPARTMENT_MANAGER') &&
      principal.departmentScopes.includes(ctx.departmentId)
    ) {
      return ctx;
    }

    if (ctx.ownerUserId === principal.userId || (ctx.memberRole && canManageProjectMembers(ctx.memberRole))) {
      return ctx;
    }

    throw new ForbiddenException({
      code: 'PROJECT_MANAGE_FORBIDDEN',
      message: 'Only project owner/manager, department manager, or org admin can manage this project.'
    });
  }

  async getActiveMemberProjectIds(principal: AuthenticatedPrincipal): Promise<string[]> {
    const rows = await this.db
      .select({ projectId: projectMembers.projectId })
      .from(projectMembers)
      .where(
        and(
          eq(projectMembers.organizationId, principal.organizationId),
          eq(projectMembers.userId, principal.userId),
          eq(projectMembers.status, 'ACTIVE')
        )
      );
    return rows.map((r) => r.projectId);
  }

  async assertValidActiveHumanUser(
    organizationId: string,
    userId: string
  ): Promise<{ id: string; email: string; fullName: string }> {
    // Explicitly reject any attempt to assign a human role/task to an AI Agent UUID
    const [agentMatch] = await this.db
      .select({ id: agentProfiles.id })
      .from(agentProfiles)
      .where(eq(agentProfiles.id, userId))
      .limit(1);

    if (agentMatch) {
      throw new BadRequestException({
        code: 'AI_AGENT_ASSIGNMENT_NOT_ALLOWED',
        message: 'AI Workforce profiles cannot be assigned human project memberships or business tasks in Phase 1.3.'
      });
    }

    const [userRow] = await this.db
      .select({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        status: users.status
      })
      .from(users)
      .where(
        and(
          eq(users.id, userId),
          eq(users.organizationId, organizationId),
          isNull(users.deletedAt)
        )
      )
      .limit(1);

    if (!userRow) {
      throw new BadRequestException({
        code: 'INVALID_TARGET_USER',
        message: 'Referenced human user does not exist in this organization.'
      });
    }

    if (userRow.status !== 'ACTIVE') {
      throw new BadRequestException({
        code: 'USER_NOT_ACTIVE',
        message: 'Target user account must have ACTIVE status.'
      });
    }

    return { id: userRow.id, email: userRow.email, fullName: userRow.fullName };
  }
}
