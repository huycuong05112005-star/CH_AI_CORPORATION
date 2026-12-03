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
  isOrgAdmin: boolean;
  departmentIds: Set<string>;
  projectIds: Set<string>;
}

@Injectable()
export class RealtimeVisibilityService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: AppDatabase,
    private readonly authorizationService: AuthorizationService
  ) {}

  async resolveVisibilityContext(principal: AuthenticatedPrincipal): Promise<VisibilityContext> {
    const isOrgAdmin = this.authorizationService.isOrgAdmin(principal);
    if (isOrgAdmin) {
      return {
        isOrgAdmin: true,
        departmentIds: new Set<string>(),
        projectIds: new Set<string>()
      };
    }

    const [deptRows, projMemberRows] = await Promise.all([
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

    const departmentIds = new Set<string>(principal.departmentScopes);
    for (const d of deptRows) {
      departmentIds.add(d.departmentId);
    }
    const projectIds = new Set<string>();
    for (const pm of projMemberRows) {
      projectIds.add(pm.projectId);
    }

    return {
      isOrgAdmin: false,
      departmentIds,
      projectIds
    };
  }

  canPrincipalViewEvent(
    principal: AuthenticatedPrincipal,
    ctx: VisibilityContext,
    event: OutboxVisibilityRow
  ): boolean {
    if (event.organizationId !== principal.organizationId) {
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
      if (event.departmentId && principal.departmentScopes.includes(event.departmentId)) {
        return true;
      }
      return false;
    }

    return false;
  }
}
