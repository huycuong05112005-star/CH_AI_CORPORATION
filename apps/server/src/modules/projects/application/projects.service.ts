import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException
} from '@nestjs/common';
import type {
  AddProjectMemberDto,
  CreateProjectDto,
  ProjectDto,
  ProjectMemberDto,
  ProjectPriority,
  ProjectStatus,
  UpdateProjectDto
} from '@ch/contracts';
import type { AppDatabase } from '@ch/database';
import { projectMembers } from '@ch/database/schema';
import { and, eq } from 'drizzle-orm';
import { DRIZZLE_DB } from '../../../infrastructure/database/database.module.js';
import { ActivityService } from '../../activity/activity.service.js';
import { DepartmentsService } from '../../departments/application/departments.service.js';
import {
  AuthorizationService,
  type AuthenticatedPrincipal
} from '../../identity-access/index.js';
import { NotificationsService } from '../../notifications/notifications.service.js';
import { OutboxWriter } from '../../outbox/application/outbox-writer.service.js';
import { isAllowedProjectStatusTransition } from '../domain/project-rules.js';
import { ProjectRepository } from '../infrastructure/project.repository.js';
import { ProjectAccessService } from './project-access.service.js';

@Injectable()
export class ProjectsService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: AppDatabase,
    private readonly repository: ProjectRepository,
    private readonly accessService: ProjectAccessService,
    private readonly departmentsService: DepartmentsService,
    private readonly authorizationService: AuthorizationService,
    private readonly activityService: ActivityService,
    private readonly notificationsService: NotificationsService,
    private readonly outboxWriter: OutboxWriter
  ) {}

  async list(
    principal: AuthenticatedPrincipal,
    query: {
      page: number;
      limit: number;
      departmentId?: string;
      status?: ProjectStatus;
      priority?: ProjectPriority;
      includeArchived?: boolean;
      q?: string;
      sort?: string;
    }
  ) {
    if (query.departmentId) {
      this.authorizationService.assertDepartmentAccess(principal, query.departmentId);
    }

    const isOrgAdmin = this.authorizationService.isOrgAdmin(principal);
    const memberProjectIds = isOrgAdmin
      ? null
      : await this.accessService.getActiveMemberProjectIds(principal);

    return this.repository.list({
      organizationId: principal.organizationId,
      departmentId: query.departmentId,
      status: query.status,
      priority: query.priority,
      includeArchived: query.includeArchived,
      allowedDepartmentIds: isOrgAdmin ? null : principal.departmentScopes,
      memberProjectIds,
      restrictToScopes: !isOrgAdmin,
      q: query.q,
      sort: query.sort,
      page: query.page,
      limit: query.limit
    });
  }

  async getById(principal: AuthenticatedPrincipal, id: string): Promise<ProjectDto> {
    await this.accessService.assertReadAccess(principal, id);
    const dto = await this.repository.findById(principal.organizationId, id);
    if (!dto) {
      throw new NotFoundException('Project not found');
    }
    return dto;
  }

  async create(principal: AuthenticatedPrincipal, dto: CreateProjectDto): Promise<ProjectDto> {
    this.authorizationService.assertDepartmentAccess(principal, dto.departmentId);
    const dept = await this.departmentsService.getById(principal, dto.departmentId);
    if (!dept.isActive) {
      throw new BadRequestException('Cannot create a project inside an inactive department.');
    }

    const normalizedCode = dto.code.trim().toUpperCase();
    const existing = await this.repository.findByCode(principal.organizationId, normalizedCode);
    if (existing) {
      throw new ConflictException({
        code: 'PROJECT_CODE_EXISTS',
        message: `Project with code "${normalizedCode}" already exists.`
      });
    }

    if (dto.managerUserId) {
      await this.accessService.assertValidActiveHumanUser(
        principal.organizationId,
        dto.managerUserId
      );
    }

    const startDate = dto.startDate ? new Date(dto.startDate) : null;
    const dueDate = dto.dueDate ? new Date(dto.dueDate) : null;
    if (startDate && dueDate && dueDate < startDate) {
      throw new BadRequestException('Due date cannot be earlier than start date.');
    }

    const createdId = await this.db.transaction(async (tx) => {
      const created = await this.repository.create(
        {
          organizationId: principal.organizationId,
          departmentId: dto.departmentId,
          code: normalizedCode,
          name: dto.name.trim(),
          summary: dto.summary?.trim() || null,
          description: dto.description?.trim() || null,
          ownerUserId: principal.userId,
          managerUserId: dto.managerUserId ?? null,
          status: dto.status ?? 'DRAFT',
          priority: dto.priority ?? 'NORMAL',
          startDate,
          dueDate,
          createdByUserId: principal.userId,
          updatedByUserId: principal.userId
        },
        tx
      );

      await tx.insert(projectMembers).values({
        organizationId: principal.organizationId,
        projectId: created.id,
        userId: principal.userId,
        role: 'PROJECT_OWNER',
        status: 'ACTIVE',
        addedByUserId: principal.userId
      });

      if (dto.managerUserId && dto.managerUserId !== principal.userId) {
        await tx.insert(projectMembers).values({
          organizationId: principal.organizationId,
          projectId: created.id,
          userId: dto.managerUserId,
          role: 'PROJECT_MANAGER',
          status: 'ACTIVE',
          addedByUserId: principal.userId
        });

        await this.notificationsService.create(
          {
            organizationId: principal.organizationId,
            recipientUserId: dto.managerUserId,
            actorUserId: principal.userId,
            notificationType: 'PROJECT_MEMBER_ADDED',
            title: `Assigned as Project Manager: ${created.code}`,
            description: `You were assigned as manager on project "${created.name}".`,
            relatedResourceType: 'PROJECT',
            relatedResourceId: created.id
          },
          tx
        );
      }

      await this.activityService.record(
        {
          organizationId: principal.organizationId,
          departmentId: created.departmentId,
          projectId: created.id,
          actorUserId: principal.userId,
          eventType: 'PROJECT_CREATED',
          resourceType: 'PROJECT',
          resourceId: created.id,
          summary: `Created project ${created.code} — ${created.name}`,
          metadata: { code: created.code, status: created.status, priority: created.priority }
        },
        tx
      );

      await this.outboxWriter.record(tx, {
        organizationId: principal.organizationId,
        eventType: 'PROJECT_CREATED',
        aggregateType: 'PROJECT',
        aggregateId: created.id,
        aggregateVersion: created.version,
        actorUserId: principal.userId,
        departmentId: created.departmentId,
        projectId: created.id,
        visibilityScope: 'PROJECT'
      });

      return created.id;
    });

    return this.getById(principal, createdId);
  }

  async update(
    principal: AuthenticatedPrincipal,
    projectId: string,
    dto: UpdateProjectDto
  ): Promise<ProjectDto> {
    const ctx = await this.accessService.assertManageAccess(principal, projectId);
    const current = await this.repository.findById(principal.organizationId, projectId);
    if (!current) {
      throw new NotFoundException('Project not found');
    }

    if (current.status === 'ARCHIVED') {
      throw new BadRequestException('Archived projects cannot be modified.');
    }

    if (dto.status && !isAllowedProjectStatusTransition(current.status, dto.status)) {
      throw new BadRequestException({
        code: 'INVALID_PROJECT_STATUS_TRANSITION',
        message: `Project cannot transition from ${current.status} to ${dto.status}.`
      });
    }

    if (dto.departmentId && dto.departmentId !== ctx.departmentId) {
      this.authorizationService.assertDepartmentAccess(principal, dto.departmentId);
      await this.departmentsService.getById(principal, dto.departmentId);
    }

    if (dto.managerUserId) {
      await this.accessService.assertValidActiveHumanUser(
        principal.organizationId,
        dto.managerUserId
      );
    }

    const startDate =
      dto.startDate !== undefined
        ? dto.startDate
          ? new Date(dto.startDate)
          : null
        : undefined;
    const dueDate =
      dto.dueDate !== undefined ? (dto.dueDate ? new Date(dto.dueDate) : null) : undefined;

    const effectiveStart =
      startDate !== undefined ? startDate : current.startDate ? new Date(current.startDate) : null;
    const effectiveDue =
      dueDate !== undefined ? dueDate : current.dueDate ? new Date(current.dueDate) : null;
    if (effectiveStart && effectiveDue && effectiveDue < effectiveStart) {
      throw new BadRequestException('Due date cannot be earlier than start date.');
    }

    await this.db.transaction(async (tx) => {
      const updated = await this.repository.updateOptimistic(
        principal.organizationId,
        projectId,
        dto.version,
        {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.summary !== undefined ? { summary: dto.summary?.trim() || null } : {}),
          ...(dto.description !== undefined
            ? { description: dto.description?.trim() || null }
            : {}),
          ...(dto.departmentId !== undefined ? { departmentId: dto.departmentId } : {}),
          ...(dto.managerUserId !== undefined ? { managerUserId: dto.managerUserId } : {}),
          ...(dto.status !== undefined
            ? {
                status: dto.status,
                completedAt:
                  dto.status === 'COMPLETED'
                    ? new Date()
                    : current.status === 'COMPLETED'
                      ? null
                      : undefined
              }
            : {}),
          ...(dto.priority !== undefined ? { priority: dto.priority } : {}),
          ...(startDate !== undefined ? { startDate } : {}),
          ...(dueDate !== undefined ? { dueDate } : {}),
          updatedByUserId: principal.userId
        },
        tx
      );

      if (!updated) {
        throw new ConflictException({
          code: 'OPTIMISTIC_LOCK_CONFLICT',
          message: 'Project was modified by another user. Refresh and retry.'
        });
      }

      await this.activityService.record(
        {
          organizationId: principal.organizationId,
          departmentId: updated.departmentId,
          projectId: updated.id,
          actorUserId: principal.userId,
          eventType: 'PROJECT_UPDATED',
          resourceType: 'PROJECT',
          resourceId: updated.id,
          summary: `Updated project ${updated.code} (${updated.status})`,
          metadata: { status: updated.status, priority: updated.priority, version: updated.version }
        },
        tx
      );

      await this.outboxWriter.record(tx, {
        organizationId: principal.organizationId,
        eventType: 'PROJECT_UPDATED',
        aggregateType: 'PROJECT',
        aggregateId: updated.id,
        aggregateVersion: updated.version,
        actorUserId: principal.userId,
        departmentId: updated.departmentId,
        projectId: updated.id,
        visibilityScope: 'PROJECT'
      });
    });

    return this.getById(principal, projectId);
  }

  async archive(principal: AuthenticatedPrincipal, projectId: string): Promise<ProjectDto> {
    const ctx = await this.accessService.assertManageAccess(principal, projectId);
    if (ctx.status === 'ARCHIVED') {
      return this.getById(principal, projectId);
    }

    await this.db.transaction(async (tx) => {
      const updated = await this.repository.updateOptimistic(
        principal.organizationId,
        projectId,
        ctx.version,
        {
          status: 'ARCHIVED',
          updatedByUserId: principal.userId
        },
        tx
      );

      if (!updated) {
        throw new ConflictException({
          code: 'OPTIMISTIC_LOCK_CONFLICT',
          message: 'Project version changed concurrently. Refresh and retry.'
        });
      }

      await this.activityService.record(
        {
          organizationId: principal.organizationId,
          departmentId: updated.departmentId,
          projectId: updated.id,
          actorUserId: principal.userId,
          eventType: 'PROJECT_ARCHIVED',
          resourceType: 'PROJECT',
          resourceId: updated.id,
          summary: `Archived project ${updated.code}`,
          metadata: { code: updated.code }
        },
        tx
      );

      await this.outboxWriter.record(tx, {
        organizationId: principal.organizationId,
        eventType: 'PROJECT_ARCHIVED',
        aggregateType: 'PROJECT',
        aggregateId: updated.id,
        aggregateVersion: updated.version,
        actorUserId: principal.userId,
        departmentId: updated.departmentId,
        projectId: updated.id,
        visibilityScope: 'PROJECT'
      });
    });

    return this.getById(principal, projectId);
  }

  async listMembers(
    principal: AuthenticatedPrincipal,
    projectId: string
  ): Promise<ProjectMemberDto[]> {
    await this.accessService.assertReadAccess(principal, projectId);
    return this.repository.listMembers(principal.organizationId, projectId);
  }

  async addOrUpdateMember(
    principal: AuthenticatedPrincipal,
    projectId: string,
    dto: AddProjectMemberDto
  ): Promise<ProjectMemberDto[]> {
    const ctx = await this.accessService.assertManageAccess(principal, projectId);
    const targetUser = await this.accessService.assertValidActiveHumanUser(
      principal.organizationId,
      dto.userId
    );

    if (targetUser.id === ctx.ownerUserId && dto.role !== 'PROJECT_OWNER') {
      throw new BadRequestException('Project owner membership role cannot be downgraded.');
    }

    await this.db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(projectMembers)
        .where(
          and(
            eq(projectMembers.projectId, projectId),
            eq(projectMembers.userId, targetUser.id)
          )
        )
        .limit(1);

      if (existing) {
        await tx
          .update(projectMembers)
          .set({
            role: dto.role,
            status: 'ACTIVE',
            addedByUserId: principal.userId,
            updatedAt: new Date()
          })
          .where(eq(projectMembers.id, existing.id));
      } else {
        await tx.insert(projectMembers).values({
          organizationId: principal.organizationId,
          projectId,
          userId: targetUser.id,
          role: dto.role,
          status: 'ACTIVE',
          addedByUserId: principal.userId
        });
      }

      await this.activityService.record(
        {
          organizationId: principal.organizationId,
          departmentId: ctx.departmentId,
          projectId,
          actorUserId: principal.userId,
          eventType: 'PROJECT_MEMBER_ADDED',
          resourceType: 'PROJECT_MEMBER',
          resourceId: targetUser.id,
          summary: `Added ${targetUser.fullName} to project ${ctx.code} as ${dto.role}`,
          metadata: { userId: targetUser.id, role: dto.role }
        },
        tx
      );

      await this.notificationsService.create(
        {
          organizationId: principal.organizationId,
          recipientUserId: targetUser.id,
          actorUserId: principal.userId,
          notificationType: 'PROJECT_MEMBER_ADDED',
          title: `Added to project ${ctx.code}`,
          description: `You were added to project "${ctx.name}" with role ${dto.role}.`,
          relatedResourceType: 'PROJECT',
          relatedResourceId: projectId
        },
        tx
      );

      await this.outboxWriter.record(tx, {
        organizationId: principal.organizationId,
        eventType: 'PROJECT_MEMBER_ADDED',
        aggregateType: 'PROJECT',
        aggregateId: projectId,
        aggregateVersion: ctx.version,
        actorUserId: principal.userId,
        departmentId: ctx.departmentId,
        projectId,
        visibilityScope: 'PROJECT'
      });
    });

    return this.repository.listMembers(principal.organizationId, projectId);
  }

  async removeMember(
    principal: AuthenticatedPrincipal,
    projectId: string,
    targetUserId: string
  ): Promise<{ removed: boolean }> {
    const ctx = await this.accessService.assertManageAccess(principal, projectId);
    if (targetUserId === ctx.ownerUserId) {
      throw new BadRequestException({
        code: 'CANNOT_REMOVE_PROJECT_OWNER',
        message: 'The primary project owner cannot be removed from the project.'
      });
    }

    const [existing] = await this.db
      .select()
      .from(projectMembers)
      .where(
        and(
          eq(projectMembers.organizationId, principal.organizationId),
          eq(projectMembers.projectId, projectId),
          eq(projectMembers.userId, targetUserId),
          eq(projectMembers.status, 'ACTIVE')
        )
      )
      .limit(1);

    if (!existing) {
      throw new NotFoundException('Active project membership not found');
    }

    await this.db.transaction(async (tx) => {
      await tx
        .update(projectMembers)
        .set({ status: 'REMOVED', updatedAt: new Date() })
        .where(eq(projectMembers.id, existing.id));

      await this.activityService.record(
        {
          organizationId: principal.organizationId,
          departmentId: ctx.departmentId,
          projectId,
          actorUserId: principal.userId,
          eventType: 'PROJECT_MEMBER_REMOVED',
          resourceType: 'PROJECT_MEMBER',
          resourceId: targetUserId,
          summary: `Removed user ${targetUserId} from project ${ctx.code}`,
          metadata: { userId: targetUserId }
        },
        tx
      );

      await this.outboxWriter.record(tx, {
        organizationId: principal.organizationId,
        eventType: 'PROJECT_MEMBER_REMOVED',
        aggregateType: 'PROJECT',
        aggregateId: projectId,
        aggregateVersion: ctx.version,
        actorUserId: principal.userId,
        departmentId: ctx.departmentId,
        projectId,
        visibilityScope: 'PROJECT'
      });
    });

    return { removed: true };
  }
}
