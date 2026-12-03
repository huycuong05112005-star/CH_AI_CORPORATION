import { Inject, Injectable } from '@nestjs/common';
import type { UpdateUserPreferenceDto, UserPreferenceDto } from '@ch/contracts';
import type { AppDatabase } from '@ch/database';
import { userPreferences } from '@ch/database/schema';
import { and, eq } from 'drizzle-orm';
import { DRIZZLE_DB } from '../../infrastructure/database/database.module.js';
import type { AuthenticatedPrincipal } from '../identity-access/index.js';

@Injectable()
export class PreferencesService {
  constructor(@Inject(DRIZZLE_DB) private readonly db: AppDatabase) {}

  async getOrCreate(principal: AuthenticatedPrincipal): Promise<UserPreferenceDto> {
    const [existing] = await this.db
      .select()
      .from(userPreferences)
      .where(
        and(
          eq(userPreferences.userId, principal.userId),
          eq(userPreferences.organizationId, principal.organizationId)
        )
      )
      .limit(1);

    if (existing) {
      return this.toDto(existing);
    }

    const [created] = await this.db
      .insert(userPreferences)
      .values({
        userId: principal.userId,
        organizationId: principal.organizationId
      })
      .returning();

    if (!created) {
      throw new Error('Failed to initialize user preferences');
    }
    return this.toDto(created);
  }

  async update(
    principal: AuthenticatedPrincipal,
    dto: UpdateUserPreferenceDto
  ): Promise<UserPreferenceDto> {
    await this.getOrCreate(principal);

    const [updated] = await this.db
      .update(userPreferences)
      .set({
        ...(dto.theme !== undefined ? { theme: dto.theme } : {}),
        ...(dto.preferredInterface !== undefined
          ? { preferredInterface: dto.preferredInterface }
          : {}),
        ...(dto.defaultStartupMode !== undefined
          ? { defaultStartupMode: dto.defaultStartupMode }
          : {}),
        ...(dto.locale !== undefined ? { locale: dto.locale } : {}),
        ...(dto.timezone !== undefined ? { timezone: dto.timezone } : {}),
        ...(dto.sidebarCollapsed !== undefined
          ? { sidebarCollapsed: dto.sidebarCollapsed }
          : {}),
        updatedAt: new Date()
      })
      .where(
        and(
          eq(userPreferences.userId, principal.userId),
          eq(userPreferences.organizationId, principal.organizationId)
        )
      )
      .returning();

    if (!updated) {
      throw new Error('Failed to update user preferences');
    }
    return this.toDto(updated);
  }

  private toDto(row: typeof userPreferences.$inferSelect): UserPreferenceDto {
    return {
      userId: row.userId,
      organizationId: row.organizationId,
      theme: row.theme as UserPreferenceDto['theme'],
      preferredInterface: row.preferredInterface as UserPreferenceDto['preferredInterface'],
      defaultStartupMode: row.defaultStartupMode as UserPreferenceDto['defaultStartupMode'],
      locale: row.locale,
      timezone: row.timezone,
      sidebarCollapsed: row.sidebarCollapsed,
      updatedAt: row.updatedAt.toISOString()
    };
  }
}
