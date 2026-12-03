import { ForbiddenException, Inject, Injectable } from '@nestjs/common';
import type { UserRoleCode } from '@ch/contracts';
import type { AppDatabase } from '@ch/database';
import {
  permissions,
  rolePermissions,
  roles,
  userRoleAssignments
} from '@ch/database/schema';
import { and, eq } from 'drizzle-orm';
import { DRIZZLE_DB } from '../../infrastructure/database/database.module.js';
import type { AuthenticatedPrincipal } from './auth.decorators.js';

export interface ResolvedAccessContext {
  roles: UserRoleCode[];
  permissions: string[];
  departmentScopes: string[];
}

@Injectable()
export class AuthorizationService {
  constructor(@Inject(DRIZZLE_DB) private readonly db: AppDatabase) {}

  async resolveAccessContext(
    organizationId: string,
    userId: string
  ): Promise<ResolvedAccessContext> {
    const rows = await this.db
      .select({
        roleCode: roles.code,
        scopeType: userRoleAssignments.scopeType,
        scopeDepartmentId: userRoleAssignments.scopeDepartmentId,
        permissionCode: permissions.code
      })
      .from(userRoleAssignments)
      .innerJoin(roles, eq(userRoleAssignments.roleId, roles.id))
      .leftJoin(rolePermissions, eq(roles.id, rolePermissions.roleId))
      .leftJoin(permissions, eq(rolePermissions.permissionId, permissions.id))
      .where(
        and(
          eq(userRoleAssignments.organizationId, organizationId),
          eq(userRoleAssignments.userId, userId)
        )
      );

    const roleSet = new Set<UserRoleCode>();
    const permissionSet = new Set<string>();
    const deptScopeSet = new Set<string>();

    for (const row of rows) {
      roleSet.add(row.roleCode as UserRoleCode);
      if (row.permissionCode) {
        permissionSet.add(row.permissionCode);
      }
      if (row.scopeType === 'DEPARTMENT' && row.scopeDepartmentId) {
        deptScopeSet.add(row.scopeDepartmentId);
      }
    }

    return {
      roles: Array.from(roleSet),
      permissions: Array.from(permissionSet),
      departmentScopes: Array.from(deptScopeSet)
    };
  }

  isOrgAdmin(principal: AuthenticatedPrincipal): boolean {
    return (
      principal.roles.includes('COMPANY_OWNER') ||
      principal.roles.includes('ORGANIZATION_ADMIN')
    );
  }

  hasPermissions(principal: AuthenticatedPrincipal, required: string[]): boolean {
    if (principal.roles.includes('COMPANY_OWNER')) {
      return true;
    }
    return required.every((perm) => principal.permissions.includes(perm));
  }

  assertDepartmentAccess(principal: AuthenticatedPrincipal, departmentId: string): void {
    if (
      principal.roles.includes('COMPANY_OWNER') ||
      principal.roles.includes('ORGANIZATION_ADMIN')
    ) {
      return;
    }

    if (
      principal.departmentScopes.length > 0 &&
      !principal.departmentScopes.includes(departmentId)
    ) {
      throw new ForbiddenException({
        code: 'DEPARTMENT_SCOPE_FORBIDDEN',
        message: 'Access denied outside your assigned department scope.'
      });
    }
  }
}
