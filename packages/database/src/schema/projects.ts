import { sql } from 'drizzle-orm';
import {
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar
} from 'drizzle-orm/pg-core';
import { users } from './auth.js';
import { departments, organizations } from './organization.js';

export const projects = pgTable(
  'projects',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id),
    departmentId: uuid('department_id')
      .notNull()
      .references(() => departments.id),
    code: varchar('code', { length: 64 }).notNull(),
    name: varchar('name', { length: 200 }).notNull(),
    summary: varchar('summary', { length: 500 }),
    description: text('description'),
    ownerUserId: uuid('owner_user_id')
      .notNull()
      .references(() => users.id),
    managerUserId: uuid('manager_user_id').references(() => users.id),
    status: varchar('status', { length: 24 }).notNull().default('DRAFT'),
    priority: varchar('priority', { length: 16 }).notNull().default('NORMAL'),
    startDate: timestamp('start_date', { withTimezone: true }),
    dueDate: timestamp('due_date', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    createdByUserId: uuid('created_by_user_id')
      .notNull()
      .references(() => users.id),
    updatedByUserId: uuid('updated_by_user_id').references(() => users.id),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true })
  },
  (table) => [
    uniqueIndex('uq_projects_org_code')
      .on(table.organizationId, table.code)
      .where(sql`${table.deletedAt} IS NULL`),
    index('idx_projects_org_dept_status').on(
      table.organizationId,
      table.departmentId,
      table.status
    ),
    index('idx_projects_org_owner').on(table.organizationId, table.ownerUserId)
  ]
);

export const projectMembers = pgTable(
  'project_members',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    role: varchar('role', { length: 32 }).notNull().default('CONTRIBUTOR'),
    status: varchar('status', { length: 24 }).notNull().default('ACTIVE'),
    addedByUserId: uuid('added_by_user_id').references(() => users.id),
    addedAt: timestamp('added_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    uniqueIndex('uq_project_members_project_user').on(table.projectId, table.userId),
    index('idx_project_members_org_user_status').on(
      table.organizationId,
      table.userId,
      table.status
    )
  ]
);
