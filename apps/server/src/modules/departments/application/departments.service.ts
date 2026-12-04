import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException
} from '@nestjs/common';
import type {
  CreateDepartmentDto,
  DepartmentDto,
  UpdateDepartmentDto
} from '@ch/contracts';
import type { AppDatabase } from '@ch/database';
import { DRIZZLE_DB } from '../../../infrastructure/database/database.module.js';
import { AuditService } from '../../audit/audit.service.js';
import {
  AuthorizationService,
  type AuthenticatedPrincipal
} from '../../identity-access/index.js';
import { OutboxWriter } from '../../outbox/application/outbox-writer.service.js';
import { assertValidDepartmentFloor } from '../domain/department-rules.js';
import { DepartmentRepository } from '../infrastructure/department.repository.js';

@Injectable()
export class DepartmentsService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: AppDatabase,
    private readonly repository: DepartmentRepository,
    private readonly authorizationService: AuthorizationService,
    private readonly auditService: AuditService,
    private readonly outboxWriter: OutboxWriter
  ) {}

  async list(
    principal: AuthenticatedPrincipal,
    filter: { isActive?: boolean; q?: string }
  ): Promise<DepartmentDto[]> {
    return this.repository.list({
      organizationId: principal.organizationId,
      isActive: filter.isActive,
      q: filter.q
    });
  }

  async getById(principal: AuthenticatedPrincipal, id: string): Promise<DepartmentDto> {
    const dept = await this.repository.findById(principal.organizationId, id);
    if (!dept) {
      throw new NotFoundException('Department not found');
    }
    return dept;
  }

  async create(
    principal: AuthenticatedPrincipal,
    dto: CreateDepartmentDto,
    correlationId: string
  ): Promise<DepartmentDto> {
    assertValidDepartmentFloor(dto.floorNumber);

    const normalizedCode = dto.code.trim().toUpperCase();
    const duplicate = await this.repository.findByCode(principal.organizationId, normalizedCode);
    if (duplicate) {
      throw new ConflictException({
        code: 'DEPARTMENT_CODE_EXISTS',
        message: `Department with code "${normalizedCode}" already exists.`
      });
    }

    if (dto.parentDepartmentId) {
      const parent = await this.repository.findById(
        principal.organizationId,
        dto.parentDepartmentId
      );
      if (!parent) {
        throw new BadRequestException('Referenced parent department does not exist');
      }
    }

    return this.db.transaction(async (tx) => {
      const created = await this.repository.create(
        {
          organizationId: principal.organizationId,
          code: normalizedCode,
          name: dto.name.trim(),
          description: dto.description ?? null,
          floorNumber: dto.floorNumber,
          parentDepartmentId: dto.parentDepartmentId ?? null,
          displayOrder: dto.displayOrder,
          managerUserId: dto.managerUserId ?? null,
          managerAgentId: dto.managerAgentId ?? null,
          config: dto.config ?? {},
          isActive: true
        },
        tx
      );

      await this.auditService.record(
        {
          organizationId: principal.organizationId,
          actorUserId: principal.userId,
          action: 'DEPARTMENT_CREATED',
          resourceType: 'DEPARTMENT',
          resourceId: created.id,
          correlationId,
          metadata: { code: created.code, floorNumber: created.floorNumber }
        },
        tx
      );

      await this.outboxWriter.record(tx, {
        organizationId: principal.organizationId,
        eventType: 'DEPARTMENT_CREATED',
        aggregateType: 'DEPARTMENT',
        aggregateId: created.id,
        aggregateVersion: 1,
        actorUserId: principal.userId,
        departmentId: created.id,
        visibilityScope: 'DEPARTMENT'
      });

      return created;
    });
  }

  async update(
    principal: AuthenticatedPrincipal,
    id: string,
    dto: UpdateDepartmentDto,
    correlationId: string
  ): Promise<DepartmentDto> {
    this.authorizationService.assertDepartmentAccess(principal, id);

    const existing = await this.repository.findById(principal.organizationId, id);
    if (!existing) {
      throw new NotFoundException('Department not found');
    }

    if (dto.floorNumber !== undefined) {
      assertValidDepartmentFloor(dto.floorNumber);
    }

    if (dto.parentDepartmentId === id) {
      throw new BadRequestException('A department cannot be its own parent');
    }

    return this.db.transaction(async (tx) => {
      const updated = await this.repository.update(
        principal.organizationId,
        id,
        {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.description !== undefined ? { description: dto.description } : {}),
          ...(dto.floorNumber !== undefined ? { floorNumber: dto.floorNumber } : {}),
          ...(dto.parentDepartmentId !== undefined
            ? { parentDepartmentId: dto.parentDepartmentId }
            : {}),
          ...(dto.displayOrder !== undefined ? { displayOrder: dto.displayOrder } : {}),
          ...(dto.managerUserId !== undefined ? { managerUserId: dto.managerUserId } : {}),
          ...(dto.managerAgentId !== undefined ? { managerAgentId: dto.managerAgentId } : {}),
          ...(dto.config !== undefined ? { config: dto.config } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {})
        },
        tx
      );

      if (!updated) {
        throw new NotFoundException('Department not found');
      }

      await this.auditService.record(
        {
          organizationId: principal.organizationId,
          actorUserId: principal.userId,
          action: 'DEPARTMENT_UPDATED',
          resourceType: 'DEPARTMENT',
          resourceId: id,
          correlationId,
          metadata: { code: updated.code, updatedFields: Object.keys(dto) }
        },
        tx
      );

      const eventType =
        existing.isActive && updated.isActive === false
          ? 'DEPARTMENT_DEACTIVATED'
          : 'DEPARTMENT_UPDATED';

      await this.outboxWriter.record(tx, {
        organizationId: principal.organizationId,
        eventType,
        aggregateType: 'DEPARTMENT',
        aggregateId: id,
        aggregateVersion: 1,
        actorUserId: principal.userId,
        departmentId: id,
        visibilityScope: 'DEPARTMENT'
      });

      return { ...updated, agentCount: existing.agentCount };
    });
  }

  async deactivate(
    principal: AuthenticatedPrincipal,
    id: string,
    correlationId: string
  ): Promise<DepartmentDto> {
    this.authorizationService.assertDepartmentAccess(principal, id);

    const existing = await this.repository.findById(principal.organizationId, id);
    if (!existing) {
      throw new NotFoundException('Department not found');
    }

    if (!existing.isActive) {
      return existing;
    }

    return this.db.transaction(async (tx) => {
      const updated = await this.repository.update(
        principal.organizationId,
        id,
        { isActive: false },
        tx
      );
      if (!updated) {
        throw new NotFoundException('Department not found');
      }

      await this.auditService.record(
        {
          organizationId: principal.organizationId,
          actorUserId: principal.userId,
          action: 'DEPARTMENT_DEACTIVATED',
          resourceType: 'DEPARTMENT',
          resourceId: id,
          correlationId,
          metadata: { code: updated.code }
        },
        tx
      );

      await this.outboxWriter.record(tx, {
        organizationId: principal.organizationId,
        eventType: 'DEPARTMENT_DEACTIVATED',
        aggregateType: 'DEPARTMENT',
        aggregateId: id,
        aggregateVersion: 1,
        actorUserId: principal.userId,
        departmentId: id,
        visibilityScope: 'DEPARTMENT'
      });

      return { ...updated, agentCount: existing.agentCount };
    });
  }
}
