import { sql } from 'drizzle-orm';
import {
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
import { users } from './auth.js';
import { departments, organizations } from './organization.js';
import { projects } from './projects.js';
import { tasks } from './tasks.js';

export const activityEvents = pgTable(
  'activity_events',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id),
    departmentId: uuid('department_id').references(() => departments.id),
    projectId: uuid('project_id').references(() => projects.id),
    taskId: uuid('task_id').references(() => tasks.id),
    actorUserId: uuid('actor_user_id').references(() => users.id),
    eventType: varchar('event_type', { length: 64 }).notNull(),
    resourceType: varchar('resource_type', { length: 64 }).notNull(),
    resourceId: uuid('resource_id').notNull(),
    summary: varchar('summary', { length: 500 }).notNull(),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index('idx_activity_org_created').on(table.organizationId, table.createdAt),
    index('idx_activity_project').on(table.projectId, table.createdAt),
    index('idx_activity_task').on(table.taskId, table.createdAt),
    index('idx_activity_dept').on(table.departmentId, table.createdAt)
  ]
);

export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id),
    recipientUserId: uuid('recipient_user_id')
      .notNull()
      .references(() => users.id),
    actorUserId: uuid('actor_user_id').references(() => users.id),
    notificationType: varchar('notification_type', { length: 64 }).notNull(),
    title: varchar('title', { length: 200 }).notNull(),
    description: text('description').notNull(),
    relatedResourceType: varchar('related_resource_type', { length: 64 }),
    relatedResourceId: uuid('related_resource_id'),
    readAt: timestamp('read_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index('idx_notifications_recipient').on(
      table.organizationId,
      table.recipientUserId,
      table.readAt,
      table.createdAt
    )
  ]
);

export const fileAssets = pgTable(
  'file_assets',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id),
    uploadedByUserId: uuid('uploaded_by_user_id')
      .notNull()
      .references(() => users.id),
    originalFilename: varchar('original_filename', { length: 255 }).notNull(),
    storageKey: varchar('storage_key', { length: 500 }).notNull(),
    mimeType: varchar('mime_type', { length: 160 }).notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    sha256Checksum: varchar('sha256_checksum', { length: 64 }).notNull(),
    storageProvider: varchar('storage_provider', { length: 32 }).notNull().default('LOCAL_FS'),
    state: varchar('state', { length: 32 }).notNull().default('AVAILABLE'),
    avScanStatus: varchar('av_scan_status', { length: 32 }).notNull().default('NOT_INTEGRATED'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true })
  },
  (table) => [
    uniqueIndex('uq_file_assets_storage_key').on(table.storageKey),
    index('idx_file_assets_org_state').on(table.organizationId, table.state)
  ]
);

export const projectFileLinks = pgTable(
  'project_file_links',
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
    fileId: uuid('file_id')
      .notNull()
      .references(() => fileAssets.id),
    linkedByUserId: uuid('linked_by_user_id')
      .notNull()
      .references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    uniqueIndex('uq_project_file_links').on(table.projectId, table.fileId),
    index('idx_project_file_links_org_project').on(table.organizationId, table.projectId)
  ]
);

export const taskFileLinks = pgTable(
  'task_file_links',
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
    fileId: uuid('file_id')
      .notNull()
      .references(() => fileAssets.id),
    linkedByUserId: uuid('linked_by_user_id')
      .notNull()
      .references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    uniqueIndex('uq_task_file_links').on(table.taskId, table.fileId),
    index('idx_task_file_links_org_task').on(table.organizationId, table.taskId)
  ]
);
