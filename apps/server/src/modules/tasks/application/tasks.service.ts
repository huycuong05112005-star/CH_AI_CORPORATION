import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException
} from '@nestjs/common';
import type {
  ChangeTaskStatusDto,
  CreateTaskCommentDto,
  CreateTaskDto,
  ReopenTaskDto,
  TaskCommentDto,
  TaskDto,
  TaskPriority,
  TaskStatus,
  UpdateTaskCommentDto,
  UpdateTaskDto
} from '@ch/contracts';
import type { AppDatabase } from '@ch/database';
import {
  projectMembers,
  taskComments,
  tasks,
  userRoleAssignments,
  roles
} from '@ch/database/schema';
import { and, eq, isNull } from 'drizzle-orm';
import { DRIZZLE_DB } from '../../../infrastructure/database/database.module.js';
import { ActivityService } from '../../activity/activity.service.js';
import {
  AuthorizationService,
  type AuthenticatedPrincipal
} from '../../identity-access/index.js';
import { NotificationsService } from '../../notifications/notifications.service.js';
import { OutboxWriter } from '../../outbox/application/outbox-writer.service.js';
import { ProjectAccessService } from '../../projects/application/project-access.service.js';
import {
  MAX_TASK_HIERARCHY_DEPTH,
  canReopenTask,
  isAllowedTaskTransition
} from '../domain/task-rules.js';
import { TaskRepository } from '../infrastructure/task.repository.js';

@Injectable()
export class TasksService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: AppDatabase,
    private readonly repository: TaskRepository,
    private readonly projectAccessService: ProjectAccessService,
    private readonly authorizationService: AuthorizationService,
    private readonly activityService: ActivityService,
    private readonly notificationsService: NotificationsService,
    private readonly outboxWriter: OutboxWriter
  ) {}

  private async validateAssigneeEligibility(
    organizationId: string,
    projectId: string,
    departmentId: string,
    assigneeUserId: string
  ): Promise<{ id: string; email: string; fullName: string }> {
    const humanUser = await this.projectAccessService.assertValidActiveHumanUser(
      organizationId,
      assigneeUserId
    );

    const [roleRows, memberRows] = await Promise.all([
      this.db
        .select({
          roleCode: roles.code,
          scopeType: userRoleAssignments.scopeType,
          scopeDepartmentId: userRoleAssignments.scopeDepartmentId
        })
        .from(userRoleAssignments)
        .innerJoin(roles, eq(userRoleAssignments.roleId, roles.id))
        .where(
          and(
            eq(userRoleAssignments.organizationId, organizationId),
            eq(userRoleAssignments.userId, assigneeUserId)
          )
        ),
      this.db
        .select({ role: projectMembers.role })
        .from(projectMembers)
        .where(
          and(
            eq(projectMembers.organizationId, organizationId),
            eq(projectMembers.projectId, projectId),
            eq(projectMembers.userId, assigneeUserId),
            eq(projectMembers.status, 'ACTIVE')
          )
        )
        .limit(1)
    ]);

    const isOrgAdmin = roleRows.some(
      (r) => r.roleCode === 'COMPANY_OWNER' || r.roleCode === 'ORGANIZATION_ADMIN'
    );
    const hasDeptScope = roleRows.some(
      (r) =>
        r.roleCode === 'DEPARTMENT_MANAGER' &&
        (r.scopeType === 'ORG' || r.scopeDepartmentId === departmentId)
    );
    const projectMemberRole = memberRows[0]?.role;

    if (projectMemberRole === 'PROJECT_VIEWER' && !isOrgAdmin && !hasDeptScope) {
      throw new BadRequestException({
        code: 'ASSIGNEE_VIEW_ONLY',
        message: 'Read-only project viewers cannot be assigned business tasks.'
      });
    }

    if (!isOrgAdmin && !hasDeptScope && !projectMemberRole) {
      throw new BadRequestException({
        code: 'ASSIGNEE_NOT_AUTHORIZED_FOR_PROJECT',
        message:
          'Assignee must be an active member of this project or hold department/org authority.'
      });
    }

    return humanUser;
  }

  private async validateParentChain(
    executor: AppDatabase,
    organizationId: string,
    projectId: string,
    taskId: string | null,
    parentTaskId: string
  ): Promise<void> {
    if (taskId && parentTaskId === taskId) {
      throw new BadRequestException({
        code: 'TASK_SELF_PARENT',
        message: 'A task cannot be its own parent.'
      });
    }

    const visited = new Set<string>(taskId ? [taskId] : []);
    let cursorId: string | null = parentTaskId;
    let depth = 0;

    while (cursorId) {
      if (visited.has(cursorId)) {
        throw new BadRequestException({
          code: 'TASK_CIRCULAR_HIERARCHY',
          message: 'Circular parent-child task reference is prohibited.'
        });
      }
      visited.add(cursorId);
      depth += 1;
      if (depth >= MAX_TASK_HIERARCHY_DEPTH) {
        throw new BadRequestException({
          code: 'TASK_MAX_HIERARCHY_DEPTH',
          message: `Task hierarchy depth cannot exceed ${MAX_TASK_HIERARCHY_DEPTH} levels.`
        });
      }

      const [parentRow] = await executor
        .select({
          id: tasks.id,
          projectId: tasks.projectId,
          parentTaskId: tasks.parentTaskId
        })
        .from(tasks)
        .where(
          and(
            eq(tasks.id, cursorId),
            eq(tasks.organizationId, organizationId),
            isNull(tasks.deletedAt)
          )
        )
        .limit(1);

      if (!parentRow) {
        throw new BadRequestException({
          code: 'PARENT_TASK_NOT_FOUND',
          message: 'Referenced parent task does not exist in this organization.'
        });
      }

      if (parentRow.projectId !== projectId) {
        throw new BadRequestException({
          code: 'CROSS_PROJECT_HIERARCHY_FORBIDDEN',
          message: 'Parent and child tasks must belong to the same project.'
        });
      }

      cursorId = parentRow.parentTaskId;
    }
  }

  async list(
    principal: AuthenticatedPrincipal,
    query: {
      page: number;
      limit: number;
      projectId?: string;
      departmentId?: string;
      parentTaskId?: string;
      assigneeUserId?: string;
      status?: TaskStatus;
      priority?: TaskPriority;
      overdueOnly?: boolean;
      q?: string;
      sort?: string;
    }
  ) {
    if (query.projectId) {
      await this.projectAccessService.assertReadAccess(principal, query.projectId);
    }
    if (query.departmentId) {
      this.authorizationService.assertDepartmentAccess(principal, query.departmentId);
    }

    const isOrgAdmin = this.authorizationService.isOrgAdmin(principal);
    const memberProjectIds = isOrgAdmin
      ? null
      : await this.projectAccessService.getActiveMemberProjectIds(principal);

    return this.repository.list({
      organizationId: principal.organizationId,
      projectId: query.projectId,
      departmentId: query.departmentId,
      parentTaskId: query.parentTaskId,
      assigneeUserId: query.assigneeUserId,
      status: query.status,
      priority: query.priority,
      overdueOnly: query.overdueOnly,
      restrictToScopes: !isOrgAdmin,
      allowedDepartmentIds: isOrgAdmin ? null : principal.departmentScopes,
      memberProjectIds,
      q: query.q,
      sort: query.sort,
      page: query.page,
      limit: query.limit
    });
  }

  async getById(principal: AuthenticatedPrincipal, taskId: string): Promise<TaskDto> {
    const task = await this.repository.findById(principal.organizationId, taskId);
    if (!task) {
      throw new NotFoundException('Task not found');
    }
    await this.projectAccessService.assertReadAccess(principal, task.projectId);
    return task;
  }

  async create(principal: AuthenticatedPrincipal, dto: CreateTaskDto): Promise<TaskDto> {
    const projCtx = await this.projectAccessService.assertContributeAccess(
      principal,
      dto.projectId
    );
    if (projCtx.status === 'ARCHIVED') {
      throw new BadRequestException('Cannot create tasks in an archived project.');
    }

    if (dto.assigneeUserId) {
      if (!this.authorizationService.hasPermissions(principal, ['tasks:assign'])) {
        throw new ForbiddenException({
          code: 'TASK_ASSIGN_FORBIDDEN',
          message: 'You do not have permission to assign tasks.'
        });
      }
      await this.validateAssigneeEligibility(
        principal.organizationId,
        projCtx.projectId,
        projCtx.departmentId,
        dto.assigneeUserId
      );
    }

    const startDate = dto.startDate ? new Date(dto.startDate) : null;
    const dueDate = dto.dueDate ? new Date(dto.dueDate) : null;
    if (startDate && dueDate && dueDate < startDate) {
      throw new BadRequestException('Task due date cannot be earlier than start date.');
    }

    const createdId = await this.db.transaction(async (tx) => {
      if (dto.parentTaskId) {
        await this.validateParentChain(
          tx,
          principal.organizationId,
          projCtx.projectId,
          null,
          dto.parentTaskId
        );
      }

      const code = dto.code
        ? dto.code.trim().toUpperCase()
        : await this.repository.nextSequenceCode(
            principal.organizationId,
            projCtx.projectId,
            projCtx.code,
            tx
          );

      const [existingCode] = await tx
        .select({ id: tasks.id })
        .from(tasks)
        .where(
          and(
            eq(tasks.organizationId, principal.organizationId),
            eq(tasks.code, code),
            isNull(tasks.deletedAt)
          )
        )
        .limit(1);

      if (existingCode) {
        throw new ConflictException({
          code: 'TASK_CODE_EXISTS',
          message: `Task code "${code}" already exists.`
        });
      }

      const [inserted] = await tx
        .insert(tasks)
        .values({
          organizationId: principal.organizationId,
          projectId: projCtx.projectId,
          departmentId: projCtx.departmentId,
          parentTaskId: dto.parentTaskId ?? null,
          code,
          title: dto.title.trim(),
          description: dto.description?.trim() || null,
          status: dto.status ?? 'BACKLOG',
          priority: dto.priority ?? 'NORMAL',
          assigneeUserId: dto.assigneeUserId ?? null,
          createdByUserId: principal.userId,
          updatedByUserId: principal.userId,
          startDate,
          dueDate
        })
        .returning();

      if (!inserted) {
        throw new Error('Failed to create task');
      }

      await this.activityService.record(
        {
          organizationId: principal.organizationId,
          departmentId: projCtx.departmentId,
          projectId: projCtx.projectId,
          taskId: inserted.id,
          actorUserId: principal.userId,
          eventType: 'TASK_CREATED',
          resourceType: 'TASK',
          resourceId: inserted.id,
          summary: `Created task ${inserted.code}: ${inserted.title}`,
          metadata: {
            code: inserted.code,
            priority: inserted.priority,
            status: inserted.status,
            parentTaskId: inserted.parentTaskId
          }
        },
        tx
      );

      await this.outboxWriter.record(tx, {
        organizationId: principal.organizationId,
        eventType: 'TASK_CREATED',
        aggregateType: 'TASK',
        aggregateId: inserted.id,
        aggregateVersion: inserted.version,
        actorUserId: principal.userId,
        departmentId: projCtx.departmentId,
        projectId: projCtx.projectId,
        visibilityScope: 'PROJECT'
      });

      if (inserted.assigneeUserId) {
        await this.activityService.record(
          {
            organizationId: principal.organizationId,
            departmentId: projCtx.departmentId,
            projectId: projCtx.projectId,
            taskId: inserted.id,
            actorUserId: principal.userId,
            eventType: 'TASK_ASSIGNED',
            resourceType: 'TASK',
            resourceId: inserted.id,
            summary: `Assigned task ${inserted.code}`,
            metadata: { assigneeUserId: inserted.assigneeUserId }
          },
          tx
        );

        await this.outboxWriter.record(tx, {
          organizationId: principal.organizationId,
          eventType: 'TASK_ASSIGNED',
          aggregateType: 'TASK',
          aggregateId: inserted.id,
          aggregateVersion: inserted.version,
          actorUserId: principal.userId,
          departmentId: projCtx.departmentId,
          projectId: projCtx.projectId,
          visibilityScope: 'PROJECT'
        });

        await this.notificationsService.create(
          {
            organizationId: principal.organizationId,
            recipientUserId: inserted.assigneeUserId,
            actorUserId: principal.userId,
            notificationType: 'TASK_ASSIGNED',
            title: `Task assigned: ${inserted.code}`,
            description: `You have been assigned task "${inserted.title}" in project ${projCtx.code}.`,
            relatedResourceType: 'TASK',
            relatedResourceId: inserted.id
          },
          tx
        );
      }

      return inserted.id;
    });

    return this.getById(principal, createdId);
  }

  async update(
    principal: AuthenticatedPrincipal,
    taskId: string,
    dto: UpdateTaskDto
  ): Promise<TaskDto> {
    const existing = await this.getById(principal, taskId);
    const projCtx = await this.projectAccessService.assertContributeAccess(
      principal,
      existing.projectId
    );
    if (projCtx.status === 'ARCHIVED') {
      throw new BadRequestException('Tasks cannot be edited inside an archived project.');
    }

    if (dto.assigneeUserId !== undefined && dto.assigneeUserId !== existing.assigneeUserId) {
      if (!this.authorizationService.hasPermissions(principal, ['tasks:assign'])) {
        throw new ForbiddenException({
          code: 'TASK_ASSIGN_FORBIDDEN',
          message: 'You do not have permission to assign or reassign tasks.'
        });
      }
      if (dto.assigneeUserId !== null) {
        await this.validateAssigneeEligibility(
          principal.organizationId,
          existing.projectId,
          existing.departmentId,
          dto.assigneeUserId
        );
      }
    }

    await this.db.transaction(async (tx) => {
      if (dto.parentTaskId !== undefined && dto.parentTaskId !== null) {
        await this.validateParentChain(
          tx,
          principal.organizationId,
          existing.projectId,
          existing.id,
          dto.parentTaskId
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
        startDate !== undefined
          ? startDate
          : existing.startDate
            ? new Date(existing.startDate)
            : null;
      const effectiveDue =
        dueDate !== undefined ? dueDate : existing.dueDate ? new Date(existing.dueDate) : null;
      if (effectiveStart && effectiveDue && effectiveDue < effectiveStart) {
        throw new BadRequestException('Task due date cannot be earlier than start date.');
      }

      const updated = await this.repository.updateOptimistic(
        principal.organizationId,
        taskId,
        dto.version,
        {
          ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
          ...(dto.description !== undefined
            ? { description: dto.description?.trim() || null }
            : {}),
          ...(dto.priority !== undefined ? { priority: dto.priority } : {}),
          ...(dto.assigneeUserId !== undefined ? { assigneeUserId: dto.assigneeUserId } : {}),
          ...(dto.parentTaskId !== undefined ? { parentTaskId: dto.parentTaskId } : {}),
          ...(startDate !== undefined ? { startDate } : {}),
          ...(dueDate !== undefined ? { dueDate } : {}),
          updatedByUserId: principal.userId
        },
        tx
      );

      if (!updated) {
        throw new ConflictException({
          code: 'OPTIMISTIC_LOCK_CONFLICT',
          message: 'Task was modified concurrently. Refresh and retry.'
        });
      }

      if (dto.priority && dto.priority !== existing.priority) {
        await this.activityService.record(
          {
            organizationId: principal.organizationId,
            departmentId: existing.departmentId,
            projectId: existing.projectId,
            taskId: updated.id,
            actorUserId: principal.userId,
            eventType: 'TASK_PRIORITY_CHANGED',
            resourceType: 'TASK',
            resourceId: updated.id,
            summary: `Changed ${updated.code} priority from ${existing.priority} to ${dto.priority}`,
            metadata: { from: existing.priority, to: dto.priority }
          },
          tx
        );
      } else {
        await this.activityService.record(
          {
            organizationId: principal.organizationId,
            departmentId: existing.departmentId,
            projectId: existing.projectId,
            taskId: updated.id,
            actorUserId: principal.userId,
            eventType: 'TASK_UPDATED',
            resourceType: 'TASK',
            resourceId: updated.id,
            summary: `Updated task ${updated.code}`,
            metadata: { version: updated.version }
          },
          tx
        );
      }

      await this.outboxWriter.record(tx, {
        organizationId: principal.organizationId,
        eventType: 'TASK_UPDATED',
        aggregateType: 'TASK',
        aggregateId: updated.id,
        aggregateVersion: updated.version,
        actorUserId: principal.userId,
        departmentId: existing.departmentId,
        projectId: existing.projectId,
        visibilityScope: 'PROJECT'
      });

      if (
        dto.assigneeUserId !== undefined &&
        dto.assigneeUserId !== null &&
        dto.assigneeUserId !== existing.assigneeUserId
      ) {
        await this.activityService.record(
          {
            organizationId: principal.organizationId,
            departmentId: existing.departmentId,
            projectId: existing.projectId,
            taskId: updated.id,
            actorUserId: principal.userId,
            eventType: 'TASK_ASSIGNED',
            resourceType: 'TASK',
            resourceId: updated.id,
            summary: `${existing.assigneeUserId ? 'Reassigned' : 'Assigned'} task ${updated.code}`,
            metadata: {
              previousAssigneeUserId: existing.assigneeUserId,
              assigneeUserId: dto.assigneeUserId
            }
          },
          tx
        );

        await this.outboxWriter.record(tx, {
          organizationId: principal.organizationId,
          eventType: 'TASK_ASSIGNED',
          aggregateType: 'TASK',
          aggregateId: updated.id,
          aggregateVersion: updated.version,
          actorUserId: principal.userId,
          departmentId: existing.departmentId,
          projectId: existing.projectId,
          visibilityScope: 'PROJECT'
        });

        await this.notificationsService.create(
          {
            organizationId: principal.organizationId,
            recipientUserId: dto.assigneeUserId,
            actorUserId: principal.userId,
            notificationType: existing.assigneeUserId ? 'TASK_REASSIGNED' : 'TASK_ASSIGNED',
            title: `${existing.assigneeUserId ? 'Task reassigned' : 'Task assigned'}: ${updated.code}`,
            description: `Task "${updated.title}" has been assigned to you.`,
            relatedResourceType: 'TASK',
            relatedResourceId: updated.id
          },
          tx
        );
      }
    });

    return this.getById(principal, taskId);
  }

  async changeStatus(
    principal: AuthenticatedPrincipal,
    taskId: string,
    dto: ChangeTaskStatusDto
  ): Promise<TaskDto> {
    const existing = await this.getById(principal, taskId);
    const projCtx = await this.projectAccessService.assertContributeAccess(
      principal,
      existing.projectId
    );
    if (projCtx.status === 'ARCHIVED') {
      throw new BadRequestException('Tasks cannot change status inside an archived project.');
    }

    if (dto.status === 'CANCELLED') {
      if (!this.authorizationService.hasPermissions(principal, ['tasks:cancel'])) {
        throw new ForbiddenException({
          code: 'TASK_CANCEL_FORBIDDEN',
          message: 'You do not have permission to cancel tasks.'
        });
      }
    }

    if (existing.status === 'DONE' && dto.status !== 'DONE') {
      throw new BadRequestException({
        code: 'REOPEN_ENDPOINT_REQUIRED',
        message: 'Completed (DONE) tasks can only return to IN_PROGRESS via /tasks/:id/reopen with a reason.'
      });
    }

    if (!isAllowedTaskTransition(existing.status, dto.status)) {
      throw new BadRequestException({
        code: 'INVALID_TASK_STATUS_TRANSITION',
        message: `Task cannot transition from ${existing.status} to ${dto.status}.`
      });
    }

    if (dto.status === existing.status) {
      return existing;
    }

    await this.db.transaction(async (tx) => {
      const updated = await this.repository.updateOptimistic(
        principal.organizationId,
        taskId,
        dto.version,
        {
          status: dto.status,
          completedAt: dto.status === 'DONE' ? new Date() : null,
          updatedByUserId: principal.userId
        },
        tx
      );

      if (!updated) {
        throw new ConflictException({
          code: 'OPTIMISTIC_LOCK_CONFLICT',
          message: 'Task status changed concurrently. Refresh and retry.'
        });
      }

      const eventType = dto.status === 'DONE' ? 'TASK_COMPLETED' : 'TASK_STATUS_CHANGED';
      await this.activityService.record(
        {
          organizationId: principal.organizationId,
          departmentId: existing.departmentId,
          projectId: existing.projectId,
          taskId: updated.id,
          actorUserId: principal.userId,
          eventType,
          resourceType: 'TASK',
          resourceId: updated.id,
          summary: `Changed ${updated.code} status from ${existing.status} to ${dto.status}`,
          metadata: { from: existing.status, to: dto.status }
        },
        tx
      );

      await this.outboxWriter.record(tx, {
        organizationId: principal.organizationId,
        eventType,
        aggregateType: 'TASK',
        aggregateId: updated.id,
        aggregateVersion: updated.version,
        actorUserId: principal.userId,
        departmentId: existing.departmentId,
        projectId: existing.projectId,
        visibilityScope: 'PROJECT'
      });

      if (existing.assigneeUserId && existing.assigneeUserId !== principal.userId) {
        await this.notificationsService.create(
          {
            organizationId: principal.organizationId,
            recipientUserId: existing.assigneeUserId,
            actorUserId: principal.userId,
            notificationType: 'TASK_STATUS_CHANGED',
            title: `Task ${updated.code} moved to ${dto.status}`,
            description: `Task "${updated.title}" transitioned from ${existing.status} to ${dto.status}.`,
            relatedResourceType: 'TASK',
            relatedResourceId: updated.id
          },
          tx
        );
      }
    });

    return this.getById(principal, taskId);
  }

  async reopen(
    principal: AuthenticatedPrincipal,
    taskId: string,
    dto: ReopenTaskDto
  ): Promise<TaskDto> {
    const existing = await this.getById(principal, taskId);
    const projCtx = await this.projectAccessService.assertContributeAccess(
      principal,
      existing.projectId
    );
    if (projCtx.status === 'ARCHIVED') {
      throw new BadRequestException('Tasks cannot be reopened inside an archived project.');
    }

    if (!canReopenTask(existing.status)) {
      throw new BadRequestException({
        code: 'TASK_NOT_REOPENABLE',
        message: 'Only DONE tasks can be reopened.'
      });
    }

    await this.db.transaction(async (tx) => {
      const updated = await this.repository.updateOptimistic(
        principal.organizationId,
        taskId,
        dto.version,
        {
          status: 'IN_PROGRESS',
          completedAt: null,
          updatedByUserId: principal.userId
        },
        tx
      );

      if (!updated) {
        throw new ConflictException({
          code: 'OPTIMISTIC_LOCK_CONFLICT',
          message: 'Task modified concurrently. Refresh and retry.'
        });
      }

      await this.activityService.record(
        {
          organizationId: principal.organizationId,
          departmentId: existing.departmentId,
          projectId: existing.projectId,
          taskId: updated.id,
          actorUserId: principal.userId,
          eventType: 'TASK_REOPENED',
          resourceType: 'TASK',
          resourceId: updated.id,
          summary: `Reopened task ${updated.code}: ${dto.reason.trim()}`,
          metadata: { reason: dto.reason.trim(), from: 'DONE', to: 'IN_PROGRESS' }
        },
        tx
      );

      await this.outboxWriter.record(tx, {
        organizationId: principal.organizationId,
        eventType: 'TASK_REOPENED',
        aggregateType: 'TASK',
        aggregateId: updated.id,
        aggregateVersion: updated.version,
        actorUserId: principal.userId,
        departmentId: existing.departmentId,
        projectId: existing.projectId,
        visibilityScope: 'PROJECT'
      });

      if (existing.assigneeUserId && existing.assigneeUserId !== principal.userId) {
        await this.notificationsService.create(
          {
            organizationId: principal.organizationId,
            recipientUserId: existing.assigneeUserId,
            actorUserId: principal.userId,
            notificationType: 'TASK_STATUS_CHANGED',
            title: `Task reopened: ${updated.code}`,
            description: `Task "${updated.title}" was reopened: ${dto.reason.trim()}`,
            relatedResourceType: 'TASK',
            relatedResourceId: updated.id
          },
          tx
        );
      }
    });

    return this.getById(principal, taskId);
  }

  async listComments(
    principal: AuthenticatedPrincipal,
    taskId: string
  ): Promise<TaskCommentDto[]> {
    await this.getById(principal, taskId);
    return this.repository.listComments(principal.organizationId, taskId);
  }

  async addComment(
    principal: AuthenticatedPrincipal,
    taskId: string,
    dto: CreateTaskCommentDto
  ): Promise<TaskCommentDto> {
    const task = await this.getById(principal, taskId);
    const projCtx = await this.projectAccessService.assertContributeAccess(
      principal,
      task.projectId
    );
    if (projCtx.status === 'ARCHIVED') {
      throw new BadRequestException('Cannot add comments inside an archived project.');
    }

    const createdId = await this.db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(taskComments)
        .values({
          organizationId: principal.organizationId,
          taskId: task.id,
          authorUserId: principal.userId,
          content: dto.content.trim()
        })
        .returning();

      if (!inserted) {
        throw new Error('Failed to create task comment');
      }

      await this.activityService.record(
        {
          organizationId: principal.organizationId,
          departmentId: task.departmentId,
          projectId: task.projectId,
          taskId: task.id,
          actorUserId: principal.userId,
          eventType: 'TASK_COMMENT_ADDED',
          resourceType: 'TASK_COMMENT',
          resourceId: inserted.id,
          summary: `Commented on ${task.code}`,
          metadata: { preview: dto.content.trim().slice(0, 120) }
        },
        tx
      );

      await this.outboxWriter.record(tx, {
        organizationId: principal.organizationId,
        eventType: 'TASK_COMMENT_ADDED',
        aggregateType: 'TASK',
        aggregateId: task.id,
        aggregateVersion: task.version,
        actorUserId: principal.userId,
        departmentId: task.departmentId,
        projectId: task.projectId,
        visibilityScope: 'PROJECT'
      });

      const recipients = new Set<string>();
      if (task.assigneeUserId && task.assigneeUserId !== principal.userId) {
        recipients.add(task.assigneeUserId);
      }
      if (task.createdByUserId !== principal.userId) {
        recipients.add(task.createdByUserId);
      }
      for (const recipientUserId of recipients) {
        await this.notificationsService.create(
          {
            organizationId: principal.organizationId,
            recipientUserId,
            actorUserId: principal.userId,
            notificationType: 'TASK_COMMENT_ADDED',
            title: `New comment on ${task.code}`,
            description: dto.content.trim().slice(0, 200),
            relatedResourceType: 'TASK',
            relatedResourceId: task.id
          },
          tx
        );
      }

      return inserted.id;
    });

    const comments = await this.repository.listComments(principal.organizationId, taskId);
    const created = comments.find((c) => c.id === createdId);
    if (!created) {
      throw new NotFoundException('Comment not found after creation');
    }
    return created;
  }

  async updateComment(
    principal: AuthenticatedPrincipal,
    taskId: string,
    commentId: string,
    dto: UpdateTaskCommentDto
  ): Promise<TaskCommentDto> {
    await this.getById(principal, taskId);

    const [comment] = await this.db
      .select()
      .from(taskComments)
      .where(
        and(
          eq(taskComments.id, commentId),
          eq(taskComments.taskId, taskId),
          eq(taskComments.organizationId, principal.organizationId),
          isNull(taskComments.deletedAt)
        )
      )
      .limit(1);

    if (!comment) {
      throw new NotFoundException('Task comment not found');
    }

    if (comment.authorUserId !== principal.userId) {
      throw new ForbiddenException({
        code: 'COMMENT_EDIT_FORBIDDEN',
        message: 'Only the original author can edit a comment.'
      });
    }

    await this.db
      .update(taskComments)
      .set({
        content: dto.content.trim(),
        isEdited: true,
        updatedAt: new Date()
      })
      .where(eq(taskComments.id, comment.id));

    const comments = await this.repository.listComments(principal.organizationId, taskId);
    return comments.find((c) => c.id === commentId)!;
  }

  async deleteComment(
    principal: AuthenticatedPrincipal,
    taskId: string,
    commentId: string
  ): Promise<{ deleted: boolean }> {
    const task = await this.getById(principal, taskId);

    const [comment] = await this.db
      .select()
      .from(taskComments)
      .where(
        and(
          eq(taskComments.id, commentId),
          eq(taskComments.taskId, task.id),
          eq(taskComments.organizationId, principal.organizationId),
          isNull(taskComments.deletedAt)
        )
      )
      .limit(1);

    if (!comment) {
      throw new NotFoundException('Task comment not found');
    }

    if (comment.authorUserId !== principal.userId && !this.authorizationService.isOrgAdmin(principal)) {
      throw new ForbiddenException({
        code: 'COMMENT_DELETE_FORBIDDEN',
        message: 'Only the comment author or org admin can delete this comment.'
      });
    }

    await this.db
      .update(taskComments)
      .set({ deletedAt: new Date(), updatedAt: new Date() })
      .where(eq(taskComments.id, comment.id));

    return { deleted: true };
  }
}
