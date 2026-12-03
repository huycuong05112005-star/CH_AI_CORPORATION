import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException
} from '@nestjs/common';
import type {
  AgentConfigStatus,
  AgentProfileDto,
  AgentTier,
  AgentVersionDto,
  CreateAgentDto,
  UpdateAgentDto
} from '@ch/contracts';
import type { AppDatabase } from '@ch/database';
import { DRIZZLE_DB } from '../../../infrastructure/database/database.module.js';
import { AuditService } from '../../audit/audit.service.js';
import { DepartmentsService } from '../../departments/application/departments.service.js';
import {
  AuthorizationService,
  type AuthenticatedPrincipal
} from '../../identity-access/index.js';
import { OutboxWriter } from '../../outbox/application/outbox-writer.service.js';
import { WorkforceRepository } from '../infrastructure/workforce.repository.js';

@Injectable()
export class WorkforceService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: AppDatabase,
    private readonly repository: WorkforceRepository,
    private readonly departmentsService: DepartmentsService,
    private readonly authorizationService: AuthorizationService,
    private readonly auditService: AuditService,
    private readonly outboxWriter: OutboxWriter
  ) {}

  async list(
    principal: AuthenticatedPrincipal,
    query: {
      page: number;
      limit: number;
      departmentId?: string;
      agentTier?: AgentTier;
      configStatus?: AgentConfigStatus;
      q?: string;
    }
  ) {
    return this.repository.list({
      organizationId: principal.organizationId,
      ...query
    });
  }

  async getById(
    principal: AuthenticatedPrincipal,
    id: string
  ): Promise<{ profile: AgentProfileDto; versions: AgentVersionDto[] }> {
    const profile = await this.repository.findById(principal.organizationId, id);
    if (!profile) {
      throw new NotFoundException('AI agent profile not found');
    }
    const versions = await this.repository.listVersions(profile.id);
    return { profile, versions };
  }

  async create(
    principal: AuthenticatedPrincipal,
    dto: CreateAgentDto,
    correlationId: string
  ): Promise<AgentProfileDto> {
    if (dto.departmentId) {
      this.authorizationService.assertDepartmentAccess(principal, dto.departmentId);
      await this.departmentsService.getById(principal, dto.departmentId);
    }

    const normalizedCode = dto.code.trim().toUpperCase();
    const duplicate = await this.repository.findByCode(principal.organizationId, normalizedCode);
    if (duplicate) {
      throw new ConflictException({
        code: 'AGENT_CODE_EXISTS',
        message: `AI agent with code "${normalizedCode}" already exists.`
      });
    }

    const createdId = await this.db.transaction(async (tx) => {
      const created = await this.repository.createWithVersion(
        {
          organizationId: principal.organizationId,
          departmentId: dto.departmentId ?? null,
          code: normalizedCode,
          name: dto.name.trim(),
          avatarRef: dto.avatarRef ?? null,
          jobTitle: dto.jobTitle.trim(),
          agentTier: dto.agentTier,
          description: dto.description ?? null,
          responsibilities: dto.responsibilities,
          configStatus: dto.configStatus,
          systemInstructionRef: dto.systemInstructionRef.trim(),
          modelPolicyRef: dto.modelPolicyRef,
          toolConfigRef: dto.toolConfigRef,
          knowledgeScopeRef: dto.knowledgeScopeRef,
          inputSchema: dto.inputSchema,
          outputSchema: dto.outputSchema,
          currentVersion: 1
        },
        principal.userId,
        'Initial agent profile creation',
        tx
      );

      await this.auditService.record(
        {
          organizationId: principal.organizationId,
          actorUserId: principal.userId,
          action: 'AGENT_CREATED',
          resourceType: 'AGENT_PROFILE',
          resourceId: created.id,
          correlationId,
          metadata: {
            code: created.code,
            agentTier: created.agentTier,
            configStatus: created.configStatus
          }
        },
        tx
      );

      await this.outboxWriter.record(tx, {
        organizationId: principal.organizationId,
        eventType: 'AGENT_CONFIGURATION_UPDATED',
        aggregateType: 'AGENT',
        aggregateId: created.id,
        aggregateVersion: 1,
        actorUserId: principal.userId,
        departmentId: dto.departmentId ?? null,
        visibilityScope: dto.departmentId ? 'DEPARTMENT' : 'ORGANIZATION'
      });

      return created.id;
    });

    const refreshed = await this.repository.findById(principal.organizationId, createdId);
    if (!refreshed) {
      throw new Error('Failed to load created agent profile');
    }
    return refreshed;
  }

  async update(
    principal: AuthenticatedPrincipal,
    id: string,
    dto: UpdateAgentDto,
    correlationId: string
  ): Promise<AgentProfileDto> {
    const existing = await this.repository.findById(principal.organizationId, id);
    if (!existing) {
      throw new NotFoundException('AI agent profile not found');
    }

    if (existing.departmentId) {
      this.authorizationService.assertDepartmentAccess(principal, existing.departmentId);
    }
    if (dto.departmentId) {
      this.authorizationService.assertDepartmentAccess(principal, dto.departmentId);
      await this.departmentsService.getById(principal, dto.departmentId);
    }

    const nextVersion = existing.currentVersion + 1;

    await this.db.transaction(async (tx) => {
      const updated = await this.repository.updateWithVersion(
        principal.organizationId,
        id,
        nextVersion,
        {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.avatarRef !== undefined ? { avatarRef: dto.avatarRef } : {}),
          ...(dto.jobTitle !== undefined ? { jobTitle: dto.jobTitle.trim() } : {}),
          ...(dto.departmentId !== undefined ? { departmentId: dto.departmentId } : {}),
          ...(dto.agentTier !== undefined ? { agentTier: dto.agentTier } : {}),
          ...(dto.description !== undefined ? { description: dto.description } : {}),
          ...(dto.responsibilities !== undefined
            ? { responsibilities: dto.responsibilities }
            : {}),
          ...(dto.systemInstructionRef !== undefined
            ? { systemInstructionRef: dto.systemInstructionRef.trim() }
            : {}),
          ...(dto.modelPolicyRef !== undefined ? { modelPolicyRef: dto.modelPolicyRef } : {}),
          ...(dto.toolConfigRef !== undefined ? { toolConfigRef: dto.toolConfigRef } : {}),
          ...(dto.knowledgeScopeRef !== undefined
            ? { knowledgeScopeRef: dto.knowledgeScopeRef }
            : {}),
          ...(dto.inputSchema !== undefined ? { inputSchema: dto.inputSchema } : {}),
          ...(dto.outputSchema !== undefined ? { outputSchema: dto.outputSchema } : {})
        },
        principal.userId,
        dto.changeReason ?? 'Configuration updated',
        tx
      );

      if (!updated) {
        throw new NotFoundException('AI agent profile not found');
      }

      await this.auditService.record(
        {
          organizationId: principal.organizationId,
          actorUserId: principal.userId,
          action: 'AGENT_UPDATED',
          resourceType: 'AGENT_PROFILE',
          resourceId: id,
          correlationId,
          metadata: {
            code: existing.code,
            version: nextVersion,
            updatedFields: Object.keys(dto)
          }
        },
        tx
      );

      const effectiveDepartmentId = updated.departmentId ?? existing.departmentId ?? null;
      await this.outboxWriter.record(tx, {
        organizationId: principal.organizationId,
        eventType: 'AGENT_CONFIGURATION_UPDATED',
        aggregateType: 'AGENT',
        aggregateId: id,
        aggregateVersion: nextVersion,
        actorUserId: principal.userId,
        departmentId: effectiveDepartmentId,
        visibilityScope: effectiveDepartmentId ? 'DEPARTMENT' : 'ORGANIZATION'
      });
    });

    const refreshed = await this.repository.findById(principal.organizationId, id);
    if (!refreshed) {
      throw new NotFoundException('AI agent profile not found');
    }
    return refreshed;
  }

  async setConfigStatus(
    principal: AuthenticatedPrincipal,
    id: string,
    targetStatus: 'CONFIGURED' | 'DISABLED',
    correlationId: string
  ): Promise<AgentProfileDto> {
    const existing = await this.repository.findById(principal.organizationId, id);
    if (!existing) {
      throw new NotFoundException('AI agent profile not found');
    }

    if (existing.departmentId) {
      this.authorizationService.assertDepartmentAccess(principal, existing.departmentId);
    }

    if (existing.configStatus === targetStatus) {
      return existing;
    }

    const nextVersion = existing.currentVersion + 1;
    const action = targetStatus === 'CONFIGURED' ? 'AGENT_ACTIVATED' : 'AGENT_DEACTIVATED';

    await this.db.transaction(async (tx) => {
      await this.repository.updateWithVersion(
        principal.organizationId,
        id,
        nextVersion,
        { configStatus: targetStatus },
        principal.userId,
        `Status changed to ${targetStatus}`,
        tx
      );

      await this.auditService.record(
        {
          organizationId: principal.organizationId,
          actorUserId: principal.userId,
          action,
          resourceType: 'AGENT_PROFILE',
          resourceId: id,
          correlationId,
          metadata: { code: existing.code, configStatus: targetStatus }
        },
        tx
      );

      await this.outboxWriter.record(tx, {
        organizationId: principal.organizationId,
        eventType: 'AGENT_CONFIGURATION_UPDATED',
        aggregateType: 'AGENT',
        aggregateId: id,
        aggregateVersion: nextVersion,
        actorUserId: principal.userId,
        departmentId: existing.departmentId,
        visibilityScope: existing.departmentId ? 'DEPARTMENT' : 'ORGANIZATION'
      });
    });

    const refreshed = await this.repository.findById(principal.organizationId, id);
    if (!refreshed) {
      throw new NotFoundException('AI agent profile not found');
    }
    return refreshed;
  }
}
