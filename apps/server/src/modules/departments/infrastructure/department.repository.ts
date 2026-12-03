import { Inject, Injectable } from '@nestjs/common';
import type { DepartmentDto } from '@ch/contracts';
import type { AppDatabase } from '@ch/database';
import { agentProfiles, departments } from '@ch/database/schema';
import { and, asc, desc, eq, ilike, isNull, or, sql } from 'drizzle-orm';
import { DRIZZLE_DB } from '../../../infrastructure/database/database.module.js';

export interface ListDepartmentsFilter {
  organizationId: string;
  isActive?: boolean;
  q?: string;
}

@Injectable()
export class DepartmentRepository {
  constructor(@Inject(DRIZZLE_DB) private readonly db: AppDatabase) {}

  async list(filter: ListDepartmentsFilter): Promise<DepartmentDto[]> {
    const conditions = [
      eq(departments.organizationId, filter.organizationId),
      isNull(departments.deletedAt)
    ];

    if (filter.isActive !== undefined) {
      conditions.push(eq(departments.isActive, filter.isActive));
    }

    if (filter.q && filter.q.trim().length > 0) {
      const pattern = `%${filter.q.trim()}%`;
      conditions.push(
        or(
          ilike(departments.code, pattern),
          ilike(departments.name, pattern),
          ilike(departments.description, pattern)
        )!
      );
    }

    const rows = await this.db
      .select()
      .from(departments)
      .where(and(...conditions))
      .orderBy(desc(departments.floorNumber), asc(departments.displayOrder), asc(departments.name));

    const agentCounts = await this.db
      .select({
        departmentId: agentProfiles.departmentId,
        count: sql<number>`count(*)::int`
      })
      .from(agentProfiles)
      .where(
        and(
          eq(agentProfiles.organizationId, filter.organizationId),
          isNull(agentProfiles.deletedAt)
        )
      )
      .groupBy(agentProfiles.departmentId);

    const countMap = new Map<string, number>();
    for (const c of agentCounts) {
      if (c.departmentId) {
        countMap.set(c.departmentId, c.count);
      }
    }

    return rows.map((row) => this.toDto(row, countMap.get(row.id) ?? 0));
  }

  async findById(organizationId: string, departmentId: string): Promise<DepartmentDto | null> {
    const [row] = await this.db
      .select()
      .from(departments)
      .where(
        and(
          eq(departments.id, departmentId),
          eq(departments.organizationId, organizationId),
          isNull(departments.deletedAt)
        )
      )
      .limit(1);

    if (!row) return null;

    const [countRow] = await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(agentProfiles)
      .where(
        and(
          eq(agentProfiles.organizationId, organizationId),
          eq(agentProfiles.departmentId, departmentId),
          isNull(agentProfiles.deletedAt)
        )
      );

    return this.toDto(row, countRow?.count ?? 0);
  }

  async findByCode(organizationId: string, code: string): Promise<DepartmentDto | null> {
    const [row] = await this.db
      .select()
      .from(departments)
      .where(
        and(
          eq(departments.organizationId, organizationId),
          eq(departments.code, code),
          isNull(departments.deletedAt)
        )
      )
      .limit(1);

    return row ? this.toDto(row, 0) : null;
  }

  async create(
    data: typeof departments.$inferInsert,
    tx?: AppDatabase
  ): Promise<DepartmentDto> {
    const exec = tx ?? this.db;
    const [created] = await exec.insert(departments).values(data).returning();
    if (!created) {
      throw new Error('Failed to create department');
    }
    return this.toDto(created, 0);
  }

  async update(
    organizationId: string,
    departmentId: string,
    data: Partial<typeof departments.$inferInsert>,
    tx?: AppDatabase
  ): Promise<DepartmentDto | null> {
    const exec = tx ?? this.db;
    const [updated] = await exec
      .update(departments)
      .set({ ...data, updatedAt: new Date() })
      .where(
        and(
          eq(departments.id, departmentId),
          eq(departments.organizationId, organizationId),
          isNull(departments.deletedAt)
        )
      )
      .returning();

    return updated ? this.toDto(updated, 0) : null;
  }

  private toDto(row: typeof departments.$inferSelect, agentCount: number): DepartmentDto {
    return {
      id: row.id,
      organizationId: row.organizationId,
      code: row.code,
      name: row.name,
      description: row.description,
      floorNumber: row.floorNumber,
      parentDepartmentId: row.parentDepartmentId,
      displayOrder: row.displayOrder,
      managerUserId: row.managerUserId,
      managerAgentId: row.managerAgentId,
      config: row.config,
      isActive: row.isActive,
      agentCount,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString()
    };
  }
}
