import { Inject, Injectable } from '@nestjs/common';
import type {
  AgentConfigStatus,
  AgentProfileDto,
  AgentTier,
  AgentVersionDto
} from '@ch/contracts';
import type { AppDatabase } from '@ch/database';
import { agentProfiles, agentVersions, departments } from '@ch/database/schema';
import { and, asc, desc, eq, ilike, isNull, or, sql } from 'drizzle-orm';
import { DRIZZLE_DB } from '../../../infrastructure/database/database.module.js';

export interface ListAgentsFilter {
  organizationId: string;
  page: number;
  limit: number;
  departmentId?: string;
  agentTier?: AgentTier;
  configStatus?: AgentConfigStatus;
  q?: string;
}

@Injectable()
export class WorkforceRepository {
  constructor(@Inject(DRIZZLE_DB) private readonly db: AppDatabase) {}

  async list(filter: ListAgentsFilter): Promise<{
    items: AgentProfileDto[];
    totalElements: number;
  }> {
    const conditions = [
      eq(agentProfiles.organizationId, filter.organizationId),
      isNull(agentProfiles.deletedAt)
    ];

    if (filter.departmentId) {
      conditions.push(eq(agentProfiles.departmentId, filter.departmentId));
    }
    if (filter.agentTier) {
      conditions.push(eq(agentProfiles.agentTier, filter.agentTier));
    }
    if (filter.configStatus) {
      conditions.push(eq(agentProfiles.configStatus, filter.configStatus));
    }
    if (filter.q && filter.q.trim().length > 0) {
      const pattern = `%${filter.q.trim()}%`;
      conditions.push(
        or(
          ilike(agentProfiles.code, pattern),
          ilike(agentProfiles.name, pattern),
          ilike(agentProfiles.jobTitle, pattern)
        )!
      );
    }

    const whereClause = and(...conditions);
    const offset = (filter.page - 1) * filter.limit;

    const [countResult, rows] = await Promise.all([
      this.db
        .select({ count: sql<number>`count(*)::int` })
        .from(agentProfiles)
        .where(whereClause),
      this.db
        .select({
          agent: agentProfiles,
          departmentCode: departments.code,
          departmentName: departments.name
        })
        .from(agentProfiles)
        .leftJoin(departments, eq(agentProfiles.departmentId, departments.id))
        .where(whereClause)
        .orderBy(asc(agentProfiles.agentTier), asc(agentProfiles.code))
        .limit(filter.limit)
        .offset(offset)
    ]);

    return {
      totalElements: countResult[0]?.count ?? 0,
      items: rows.map((r) => this.toDto(r.agent, r.departmentCode, r.departmentName))
    };
  }

  async findById(organizationId: string, agentId: string): Promise<AgentProfileDto | null> {
    const [row] = await this.db
      .select({
        agent: agentProfiles,
        departmentCode: departments.code,
        departmentName: departments.name
      })
      .from(agentProfiles)
      .leftJoin(departments, eq(agentProfiles.departmentId, departments.id))
      .where(
        and(
          eq(agentProfiles.id, agentId),
          eq(agentProfiles.organizationId, organizationId),
          isNull(agentProfiles.deletedAt)
        )
      )
      .limit(1);

    return row ? this.toDto(row.agent, row.departmentCode, row.departmentName) : null;
  }

  async findByCode(organizationId: string, code: string): Promise<AgentProfileDto | null> {
    const [row] = await this.db
      .select()
      .from(agentProfiles)
      .where(
        and(
          eq(agentProfiles.organizationId, organizationId),
          eq(agentProfiles.code, code),
          isNull(agentProfiles.deletedAt)
        )
      )
      .limit(1);

    return row ? this.toDto(row, null, null) : null;
  }

  async createWithVersion(
    data: typeof agentProfiles.$inferInsert,
    createdByUserId: string,
    changeReason: string,
    tx: AppDatabase
  ): Promise<AgentProfileDto> {
    const [created] = await tx.insert(agentProfiles).values(data).returning();
    if (!created) {
      throw new Error('Failed to create agent profile');
    }

    await tx.insert(agentVersions).values({
      agentId: created.id,
      versionNumber: 1,
      snapshotConfig: this.buildSnapshot(created),
      changeReason,
      createdByUserId
    });

    return this.toDto(created, null, null);
  }

  async updateWithVersion(
    organizationId: string,
    agentId: string,
    nextVersion: number,
    data: Partial<typeof agentProfiles.$inferInsert>,
    createdByUserId: string,
    changeReason: string,
    tx: AppDatabase
  ): Promise<AgentProfileDto | null> {
    const [updated] = await tx
      .update(agentProfiles)
      .set({
        ...data,
        currentVersion: nextVersion,
        updatedAt: new Date()
      })
      .where(
        and(
          eq(agentProfiles.id, agentId),
          eq(agentProfiles.organizationId, organizationId),
          isNull(agentProfiles.deletedAt)
        )
      )
      .returning();

    if (!updated) return null;

    await tx.insert(agentVersions).values({
      agentId: updated.id,
      versionNumber: nextVersion,
      snapshotConfig: this.buildSnapshot(updated),
      changeReason,
      createdByUserId
    });

    return this.toDto(updated, null, null);
  }

  async listVersions(agentId: string): Promise<AgentVersionDto[]> {
    const rows = await this.db
      .select()
      .from(agentVersions)
      .where(eq(agentVersions.agentId, agentId))
      .orderBy(desc(agentVersions.versionNumber));

    return rows.map((row) => ({
      id: row.id,
      agentId: row.agentId,
      versionNumber: row.versionNumber,
      snapshotConfig: row.snapshotConfig,
      changeReason: row.changeReason,
      createdByUserId: row.createdByUserId,
      createdAt: row.createdAt.toISOString()
    }));
  }

  private buildSnapshot(row: typeof agentProfiles.$inferSelect): Record<string, unknown> {
    return {
      code: row.code,
      name: row.name,
      jobTitle: row.jobTitle,
      agentTier: row.agentTier,
      departmentId: row.departmentId,
      configStatus: row.configStatus,
      systemInstructionRef: row.systemInstructionRef,
      modelPolicyRef: row.modelPolicyRef,
      toolConfigRef: row.toolConfigRef,
      knowledgeScopeRef: row.knowledgeScopeRef,
      inputSchema: row.inputSchema,
      outputSchema: row.outputSchema
    };
  }

  private toDto(
    row: typeof agentProfiles.$inferSelect,
    departmentCode: string | null,
    departmentName: string | null
  ): AgentProfileDto {
    return {
      id: row.id,
      organizationId: row.organizationId,
      departmentId: row.departmentId,
      departmentCode,
      departmentName,
      code: row.code,
      name: row.name,
      avatarRef: row.avatarRef,
      jobTitle: row.jobTitle,
      agentTier: row.agentTier as AgentTier,
      description: row.description,
      responsibilities: row.responsibilities,
      configStatus: row.configStatus as AgentConfigStatus,
      systemInstructionRef: row.systemInstructionRef,
      modelPolicyRef: row.modelPolicyRef,
      toolConfigRef: row.toolConfigRef,
      knowledgeScopeRef: row.knowledgeScopeRef,
      inputSchema: row.inputSchema,
      outputSchema: row.outputSchema,
      currentVersion: row.currentVersion,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString()
    };
  }
}
