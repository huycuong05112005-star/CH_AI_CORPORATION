import { sql } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar
} from 'drizzle-orm/pg-core';

export const organizations = pgTable(
  'organizations',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    code: varchar('code', { length: 64 }).notNull(),
    name: varchar('name', { length: 160 }).notNull(),
    slug: varchar('slug', { length: 120 }).notNull(),
    description: text('description'),
    brandingConfig: jsonb('branding_config').$type<Record<string, unknown>>().notNull().default({}),
    timezone: varchar('timezone', { length: 64 }).notNull().default('Asia/Ho_Chi_Minh'),
    locale: varchar('locale', { length: 24 }).notNull().default('vi-VN'),
    status: varchar('status', { length: 24 }).notNull().default('ACTIVE'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true })
  },
  (table) => [
    uniqueIndex('uq_organizations_code').on(table.code),
    uniqueIndex('uq_organizations_slug').on(table.slug)
  ]
);

export const departments = pgTable(
  'departments',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id),
    code: varchar('code', { length: 64 }).notNull(),
    name: varchar('name', { length: 160 }).notNull(),
    description: text('description'),
    floorNumber: integer('floor_number').notNull(),
    parentDepartmentId: uuid('parent_department_id'),
    displayOrder: integer('display_order').notNull().default(0),
    managerUserId: uuid('manager_user_id'),
    managerAgentId: uuid('manager_agent_id'),
    config: jsonb('config').$type<Record<string, unknown>>().notNull().default({}),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true })
  },
  (table) => [
    uniqueIndex('uq_departments_org_code')
      .on(table.organizationId, table.code)
      .where(sql`${table.deletedAt} IS NULL`),
    index('idx_departments_org_floor').on(table.organizationId, table.floorNumber)
  ]
);
