import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException
} from '@nestjs/common';
import type { UpdateUserDto, UserListItem, UserRoleCode } from '@ch/contracts';
import type { AppDatabase } from '@ch/database';
import {
  roles,
  userRoleAssignments,
  userSessions,
  users
} from '@ch/database/schema';
import { and, desc, eq, inArray, isNull } from 'drizzle-orm';
import { DRIZZLE_DB } from '../../infrastructure/database/database.module.js';
import { AuditService } from '../audit/audit.service.js';
import type { AuthenticatedPrincipal } from './auth.decorators.js';

@Injectable()
export class UsersService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: AppDatabase,
    private readonly auditService: AuditService
  ) {}

  async list(organizationId: string): Promise<UserListItem[]> {
    const userRows = await this.db
      .select()
      .from(users)
      .where(and(eq(users.organizationId, organizationId), isNull(users.deletedAt)))
      .orderBy(desc(users.createdAt));

    if (userRows.length === 0) return [];

    const userIds = userRows.map((u) => u.id);
    const roleRows = await this.db
      .select({
        userId: userRoleAssignments.userId,
        roleCode: roles.code
      })
      .from(userRoleAssignments)
      .innerJoin(roles, eq(userRoleAssignments.roleId, roles.id))
      .where(
        and(
          eq(userRoleAssignments.organizationId, organizationId),
          inArray(userRoleAssignments.userId, userIds)
        )
      );

    const rolesMap = new Map<string, Set<UserRoleCode>>();
    for (const r of roleRows) {
      const existing = rolesMap.get(r.userId) ?? new Set<UserRoleCode>();
      existing.add(r.roleCode as UserRoleCode);
      rolesMap.set(r.userId, existing);
    }

    return userRows.map((u) => ({
      id: u.id,
      organizationId: u.organizationId,
      email: u.email,
      fullName: u.fullName,
      avatarUrl: u.avatarUrl,
      status: u.status as UserListItem['status'],
      roles: Array.from(rolesMap.get(u.id) ?? []),
      lastLoginAt: u.lastLoginAt ? u.lastLoginAt.toISOString() : null,
      createdAt: u.createdAt.toISOString(),
      updatedAt: u.updatedAt.toISOString()
    }));
  }

  async getById(organizationId: string, userId: string): Promise<UserListItem> {
    const all = await this.list(organizationId);
    const match = all.find((u) => u.id === userId);
    if (!match) {
      throw new NotFoundException('User not found');
    }
    return match;
  }

  async update(
    principal: AuthenticatedPrincipal,
    userId: string,
    dto: UpdateUserDto,
    correlationId: string
  ): Promise<UserListItem> {
    const existing = await this.getById(principal.organizationId, userId);

    if (
      userId === principal.userId &&
      dto.status &&
      dto.status !== 'ACTIVE'
    ) {
      throw new BadRequestException('Cannot deactivate your own active owner/admin account');
    }

    if (
      existing.roles.includes('COMPANY_OWNER') &&
      dto.roleCodes &&
      !dto.roleCodes.includes('COMPANY_OWNER')
    ) {
      throw new BadRequestException('Cannot remove COMPANY_OWNER role from owner account');
    }

    await this.db.transaction(async (tx) => {
      if (dto.fullName !== undefined || dto.status !== undefined) {
        await tx
          .update(users)
          .set({
            ...(dto.fullName !== undefined ? { fullName: dto.fullName } : {}),
            ...(dto.status !== undefined ? { status: dto.status } : {}),
            updatedAt: new Date()
          })
          .where(
            and(eq(users.id, userId), eq(users.organizationId, principal.organizationId))
          );
      }

      if (dto.status && dto.status !== 'ACTIVE') {
        await tx
          .update(userSessions)
          .set({ revokedAt: new Date(), revokedReason: 'USER_SUSPENDED' })
          .where(and(eq(userSessions.userId, userId), isNull(userSessions.revokedAt)));
      }

      if (dto.roleCodes) {
        const targetRoles = await tx
          .select()
          .from(roles)
          .where(inArray(roles.code, dto.roleCodes));

        await tx
          .delete(userRoleAssignments)
          .where(
            and(
              eq(userRoleAssignments.organizationId, principal.organizationId),
              eq(userRoleAssignments.userId, userId)
            )
          );

        for (const r of targetRoles) {
          if (r.code === 'DEPARTMENT_MANAGER' && dto.departmentIds && dto.departmentIds.length > 0) {
            for (const deptId of dto.departmentIds) {
              await tx.insert(userRoleAssignments).values({
                organizationId: principal.organizationId,
                userId,
                roleId: r.id,
                scopeType: 'DEPARTMENT',
                scopeDepartmentId: deptId
              });
            }
          } else {
            await tx.insert(userRoleAssignments).values({
              organizationId: principal.organizationId,
              userId,
              roleId: r.id,
              scopeType: 'ORG'
            });
          }
        }
      }

      await this.auditService.record(
        {
          organizationId: principal.organizationId,
          actorUserId: principal.userId,
          action: dto.status === 'SUSPENDED' ? 'USER_DEACTIVATED' : 'USER_UPDATED',
          resourceType: 'USER',
          resourceId: userId,
          correlationId,
          metadata: {
            updatedFields: Object.keys(dto)
          }
        },
        tx
      );
    });

    return this.getById(principal.organizationId, userId);
  }
}
