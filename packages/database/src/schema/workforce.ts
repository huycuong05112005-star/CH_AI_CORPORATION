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

export const agentProfiles = pgTable(
  'agent_profiles',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id),
    departmentId: uuid('department_id').references(() => departments.id),
    code: varchar('code', { length: 64 }).notNull(),
    name: varchar('name', { length: 160 }).notNull(),
    avatarRef: text('avatar_ref'),
    jobTitle: varchar('job_title', { length: 160 }).notNull(),
    agentTier: varchar('agent_tier', { length: 24 }).notNull().default('SPECIALIST'),
    description: text('description'),
    responsibilities: jsonb('responsibilities').$type<string[]>().notNull().default([]),
    configStatus: varchar('config_status', { length: 24 }).notNull().default('DRAFT'),
    systemInstructionRef: text('system_instruction_ref').notNull(),
    modelPolicyRef: jsonb('model_policy_ref').$type<Record<string, unknown>>().notNull().default({}),
    toolConfigRef: jsonb('tool_config_ref').$type<Record<string, unknown>>().notNull().default({}),
    knowledgeScopeRef: jsonb('knowledge_scope_ref')
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    inputSchema: jsonb('input_schema').$type<Record<string, unknown>>().notNull().default({}),
    outputSchema: jsonb('output_schema').$type<Record<string, unknown>>().notNull().default({}),
    currentVersion: integer('current_version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true })
  },
  (table) => [
    uniqueIndex('uq_agent_profiles_org_code')
      .on(table.organizationId, table.code)
      .where(sql`${table.deletedAt} IS NULL`),
    index('idx_agent_profiles_dept_status').on(
      table.organizationId,
      table.departmentId,
      table.configStatus
    )
  ]
);

export const agentVersions = pgTable(
  'agent_versions',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    agentId: uuid('agent_id')
      .notNull()
      .references(() => agentProfiles.id),
    versionNumber: integer('version_number').notNull(),
    snapshotConfig: jsonb('snapshot_config').$type<Record<string, unknown>>().notNull(),
    changeReason: text('change_reason'),
    createdByUserId: uuid('created_by_user_id').references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    uniqueIndex('uq_agent_versions_agent_version').on(table.agentId, table.versionNumber)
  ]
);
