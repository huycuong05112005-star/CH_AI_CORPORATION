import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { OrganizationDto, UpdateOrganizationDto } from '@ch/contracts';
import type { AppDatabase } from '@ch/database';
import { organizations } from '@ch/database/schema';
import { and, eq, isNull } from 'drizzle-orm';
import { DRIZZLE_DB } from '../../infrastructure/database/database.module.js';
import { AuditService } from '../audit/audit.service.js';
import type { AuthenticatedPrincipal } from '../identity-access/index.js';
import { OutboxWriter } from '../outbox/application/outbox-writer.service.js';

@Injectable()
export class OrganizationService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: AppDatabase,
    private readonly auditService: AuditService,
    private readonly outboxWriter: OutboxWriter
  ) {}

  async getByOrganizationId(organizationId: string): Promise<OrganizationDto> {
    const [org] = await this.db
      .select()
      .from(organizations)
      .where(and(eq(organizations.id, organizationId), isNull(organizations.deletedAt)))
      .limit(1);

    if (!org) {
      throw new NotFoundException('Organization not found');
    }

    return this.toDto(org);
  }

  async update(
    principal: AuthenticatedPrincipal,
    dto: UpdateOrganizationDto,
    correlationId: string
  ): Promise<OrganizationDto> {
    await this.getByOrganizationId(principal.organizationId);

    const [updated] = await this.db.transaction(async (tx) => {
      const [row] = await tx
        .update(organizations)
        .set({
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.description !== undefined ? { description: dto.description } : {}),
          ...(dto.brandingConfig !== undefined ? { brandingConfig: dto.brandingConfig } : {}),
          ...(dto.timezone !== undefined ? { timezone: dto.timezone } : {}),
          ...(dto.locale !== undefined ? { locale: dto.locale } : {}),
          ...(dto.status !== undefined ? { status: dto.status } : {}),
          updatedAt: new Date()
        })
        .where(
          and(
            eq(organizations.id, principal.organizationId),
            isNull(organizations.deletedAt)
          )
        )
        .returning();

      await this.auditService.record(
        {
          organizationId: principal.organizationId,
          actorUserId: principal.userId,
          action: 'ORGANIZATION_UPDATED',
          resourceType: 'ORGANIZATION',
          resourceId: principal.organizationId,
          correlationId,
          metadata: { updatedFields: Object.keys(dto) }
        },
        tx
      );

      if (row) {
        await this.outboxWriter.record(tx, {
          organizationId: principal.organizationId,
          eventType: 'ORGANIZATION_UPDATED',
          aggregateType: 'ORGANIZATION',
          aggregateId: principal.organizationId,
          aggregateVersion: 1,
          actorUserId: principal.userId,
          visibilityScope: 'ORGANIZATION'
        });
      }

      return [row];
    });

    if (!updated) {
      throw new NotFoundException('Organization not found');
    }
    return this.toDto(updated);
  }

  private toDto(row: typeof organizations.$inferSelect): OrganizationDto {
    return {
      id: row.id,
      code: row.code,
      name: row.name,
      slug: row.slug,
      description: row.description,
      brandingConfig: row.brandingConfig,
      timezone: row.timezone,
      locale: row.locale,
      status: row.status as OrganizationDto['status'],
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString()
    };
  }
}
