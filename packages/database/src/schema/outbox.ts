import { sql } from 'drizzle-orm';
import {
  bigint,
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

export const organizationEventCounters = pgTable('organization_event_counters', {
  organizationId: uuid('organization_id')
    .primaryKey()
    .references(() => organizations.id),
  lastSequence: bigint('last_sequence', { mode: 'number' }).notNull().default(0),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
});

export const outboxEvents = pgTable(
  'outbox_events',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id),
    organizationSequence: bigint('organization_sequence', { mode: 'number' }).notNull(),
    eventType: varchar('event_type', { length: 64 }).notNull(),
    eventSchemaVersion: integer('event_schema_version').notNull().default(1),
    aggregateType: varchar('aggregate_type', { length: 64 }).notNull(),
    aggregateId: uuid('aggregate_id').notNull(),
    aggregateVersion: integer('aggregate_version').notNull().default(1),
    actorUserId: uuid('actor_user_id').references(() => users.id),
    departmentId: uuid('department_id').references(() => departments.id),
    projectId: uuid('project_id').references(() => projects.id),
    visibilityScope: varchar('visibility_scope', { length: 32 }).notNull(),
    targetUserId: uuid('target_user_id').references(() => users.id),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default({}),
    idempotencyKey: varchar('idempotency_key', { length: 160 }),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull().defaultNow(),
    availableAt: timestamp('available_at', { withTimezone: true }).notNull().defaultNow(),
    attempts: integer('attempts').notNull().default(0),
    lockedBy: varchar('locked_by', { length: 128 }),
    leaseExpiresAt: timestamp('lease_expires_at', { withTimezone: true }),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    lastError: text('last_error'),
    deadLetteredAt: timestamp('dead_lettered_at', { withTimezone: true })
  },
  (table) => [
    uniqueIndex('uq_outbox_org_seq').on(table.organizationId, table.organizationSequence),
    uniqueIndex('uq_outbox_org_idempotency').on(table.organizationId, table.idempotencyKey),
    index('idx_outbox_unpublished_poll').on(
      table.publishedAt,
      table.deadLetteredAt,
      table.availableAt,
      table.leaseExpiresAt,
      table.organizationSequence
    ),
    index('idx_outbox_replay_scope').on(
      table.organizationId,
      table.organizationSequence,
      table.departmentId,
      table.projectId,
      table.targetUserId
    ),
    index('idx_outbox_retention').on(table.publishedAt, table.occurredAt)
  ]
);
