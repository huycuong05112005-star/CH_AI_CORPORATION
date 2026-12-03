import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  boolean,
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
import { projects } from './projects.js';

export const tasks = pgTable(
  'tasks',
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
    departmentId: uuid('department_id')
      .notNull()
      .references(() => departments.id),
    parentTaskId: uuid('parent_task_id').references((): AnyPgColumn => tasks.id),
    code: varchar('code', { length: 64 }).notNull(),
    title: varchar('title', { length: 240 }).notNull(),
    description: text('description'),
    status: varchar('status', { length: 24 }).notNull().default('BACKLOG'),
    priority: varchar('priority', { length: 16 }).notNull().default('NORMAL'),
    assigneeUserId: uuid('assignee_user_id').references(() => users.id),
    createdByUserId: uuid('created_by_user_id')
      .notNull()
      .references(() => users.id),
    updatedByUserId: uuid('updated_by_user_id').references(() => users.id),
    startDate: timestamp('start_date', { withTimezone: true }),
    dueDate: timestamp('due_date', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true })
  },
  (table) => [
    uniqueIndex('uq_tasks_org_code')
      .on(table.organizationId, table.code)
      .where(sql`${table.deletedAt} IS NULL`),
    index('idx_tasks_org_project_status').on(table.organizationId, table.projectId, table.status),
    index('idx_tasks_org_dept_status').on(table.organizationId, table.departmentId, table.status),
    index('idx_tasks_org_assignee').on(table.organizationId, table.assigneeUserId),
    index('idx_tasks_parent').on(table.parentTaskId),
    index('idx_tasks_due_date').on(table.organizationId, table.dueDate)
  ]
);

export const taskComments = pgTable(
  'task_comments',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id),
    taskId: uuid('task_id')
      .notNull()
      .references(() => tasks.id),
    authorUserId: uuid('author_user_id')
      .notNull()
      .references(() => users.id),
    content: text('content').notNull(),
    isEdited: boolean('is_edited').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true })
  },
  (table) => [index('idx_task_comments_task').on(table.taskId, table.createdAt)]
);
