import { Inject, Injectable } from '@nestjs/common';
import type { EventVisibilityScope } from '@ch/contracts';
import type { AppDatabase } from '@ch/database';
import { departmentMembers, projectMembers, projects } from '@ch/database/schema';
import { and, eq } from 'drizzle-orm';
import { DRIZZLE_DB } from '../../../infrastructure/database/database.module.js';
import { AuthorizationService, type AuthenticatedPrincipal } from '../../identity-access/index.js';

export interface OutboxVisibilityRow {
  organizationId: string;
  visibilityScope: string;
  departmentId: string | null;
  projectId: string | null;
  targetUserId: string | null;
}

export interface VisibilityContext {
  hasActiveRole: boolean;
  isOrgAdmin: boolean;
  departmentIds: Set<string>;
  departmentScopes: Set<string>;
  projectIds: Set<string>;
}

@Injectable()
export class RealtimeVisibilityService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: AppDatabase,
    private readonly authorizationService: AuthorizationService
  ) {}

  async hasActiveRole(organizationId: string, userId: string): Promise<boolean> {
    const access = await this.authorizationService.resolveAccessContext(organizationId, userId);
    return access.roles.length > 0;
  }

  async resolveVisibilityContext(principal: AuthenticatedPrincipal): Promise<VisibilityContext> {
    // Query live roles, department scopes, department_members, and project_members from PostgreSQL
    // so revocations take effect immediately even on long-lived open SSE streams.
    const [access, deptRows, projMemberRows] = await Promise.all([
      this.authorizationService.resolveAccessContext(principal.organizationId, principal.userId),
      this.db
        .select({ departmentId: departmentMembers.departmentId })
        .from(departmentMembers)
        .where(eq(departmentMembers.userId, principal.userId)),
      this.db
        .select({
          projectId: projectMembers.projectId,
          departmentId: projects.departmentId
        })
        .from(projectMembers)
        .innerJoin(projects, eq(projectMembers.projectId, projects.id))
        .where(
          and(
            eq(projectMembers.organizationId, principal.organizationId),
            eq(projectMembers.userId, principal.userId),
            eq(projectMembers.status, 'ACTIVE')
          )
        )
    ]);

    if (access.roles.length === 0) {
      return {
        hasActiveRole: false,
        isOrgAdmin: false,
        departmentIds: new Set<string>(),
        departmentScopes: new Set<string>(),
        projectIds: new Set<string>()
      };
    }

    const isOrgAdmin =
      access.roles.includes('COMPANY_OWNER') || access.roles.includes('ORGANIZATION_ADMIN');
    if (isOrgAdmin) {
      return {
        hasActiveRole: true,
        isOrgAdmin: true,
        departmentIds: new Set<string>(),
        departmentScopes: new Set<string>(),
        projectIds: new Set<string>()
      };
    }

    const departmentScopes = new Set<string>(access.departmentScopes);
    const departmentIds = new Set<string>(access.departmentScopes);
    for (const d of deptRows) {
      departmentIds.add(d.departmentId);
    }
    const projectIds = new Set<string>();
    for (const pm of projMemberRows) {
      projectIds.add(pm.projectId);
    }

    return {
      hasActiveRole: true,
      isOrgAdmin: false,
      departmentIds,
      departmentScopes,
      projectIds
    };
  }

  canPrincipalViewEvent(
    principal: AuthenticatedPrincipal,
    ctx: VisibilityContext,
    event: OutboxVisibilityRow
  ): boolean {
    if (event.organizationId !== principal.organizationId || !ctx.hasActiveRole) {
      return false;
    }

    const scope = event.visibilityScope as EventVisibilityScope;

    if (scope === 'USER') {
      return Boolean(event.targetUserId && event.targetUserId === principal.userId);
    }

    if (scope === 'ORGANIZATION') {
      return true;
    }

    if (ctx.isOrgAdmin) {
      return true;
    }

    if (scope === 'DEPARTMENT') {
      return Boolean(event.departmentId && ctx.departmentIds.has(event.departmentId));
    }

    if (scope === 'PROJECT') {
      if (event.projectId && ctx.projectIds.has(event.projectId)) {
        return true;
      }
      if (event.departmentId && ctx.departmentScopes.has(event.departmentId)) {
        return true;
      }
      return false;
    }

    return false;
  }
}
