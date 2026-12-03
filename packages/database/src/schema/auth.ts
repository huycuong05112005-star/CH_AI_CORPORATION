import { sql } from 'drizzle-orm';
import {
  boolean,
  index,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar
} from 'drizzle-orm/pg-core';
import { departments, organizations } from './organization.js';

export const users = pgTable(
  'users',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id),
    email: varchar('email', { length: 255 }).notNull(),
    passwordHash: text('password_hash').notNull(),
    fullName: varchar('full_name', { length: 160 }).notNull(),
    avatarUrl: text('avatar_url'),
    status: varchar('status', { length: 24 }).notNull().default('ACTIVE'),
    lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true })
  },
  (table) => [
    uniqueIndex('uq_users_org_email')
      .on(table.organizationId, sql`LOWER(${table.email})`)
      .where(sql`${table.deletedAt} IS NULL`),
    index('idx_users_org_status').on(table.organizationId, table.status)
  ]
);

export const userSessions = pgTable(
  'user_sessions',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    refreshTokenHash: text('refresh_token_hash').notNull(),
    tokenFamilyId: uuid('token_family_id').notNull(),
    userAgent: text('user_agent'),
    ipAddress: varchar('ip_address', { length: 64 }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    revokedReason: varchar('revoked_reason', { length: 120 }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    uniqueIndex('uq_user_sessions_token_hash').on(table.refreshTokenHash),
    index('idx_user_sessions_user_family').on(table.userId, table.tokenFamilyId)
  ]
);

export const roles = pgTable(
  'roles',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    code: varchar('code', { length: 64 }).notNull(),
    name: varchar('name', { length: 120 }).notNull(),
    description: text('description'),
    isSystem: boolean('is_system').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [uniqueIndex('uq_roles_code').on(table.code)]
);

export const permissions = pgTable(
  'permissions',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    code: varchar('code', { length: 120 }).notNull(),
    description: text('description'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [uniqueIndex('uq_permissions_code').on(table.code)]
);

export const rolePermissions = pgTable(
  'role_permissions',
  {
    roleId: uuid('role_id')
      .notNull()
      .references(() => roles.id),
    permissionId: uuid('permission_id')
      .notNull()
      .references(() => permissions.id)
  },
  (table) => [primaryKey({ columns: [table.roleId, table.permissionId] })]
);

export const userRoleAssignments = pgTable(
  'user_role_assignments',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    roleId: uuid('role_id')
      .notNull()
      .references(() => roles.id),
    scopeType: varchar('scope_type', { length: 24 }).notNull().default('ORG'),
    scopeDepartmentId: uuid('scope_department_id').references(() => departments.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index('idx_user_role_assignments_user').on(table.organizationId, table.userId)
  ]
);

export const departmentMembers = pgTable(
  'department_members',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    departmentId: uuid('department_id')
      .notNull()
      .references(() => departments.id),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    memberRole: varchar('member_role', { length: 48 }).notNull().default('MEMBER'),
    joinedAt: timestamp('joined_at', { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [uniqueIndex('uq_department_members_dept_user').on(table.departmentId, table.userId)]
);

export const userPreferences = pgTable('user_preferences', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id),
  organizationId: uuid('organization_id')
    .notNull()
    .references(() => organizations.id),
  theme: varchar('theme', { length: 16 }).notNull().default('SYSTEM'),
  preferredInterface: varchar('preferred_interface', { length: 32 })
    .notNull()
    .default('ENTERPRISE_WORKSPACE'),
  defaultStartupMode: varchar('default_startup_mode', { length: 32 })
    .notNull()
    .default('ENTERPRISE_WORKSPACE'),
  locale: varchar('locale', { length: 24 }).notNull().default('vi-VN'),
  timezone: varchar('timezone', { length: 64 }).notNull().default('Asia/Ho_Chi_Minh'),
  sidebarCollapsed: boolean('sidebar_collapsed').notNull().default(false),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
});
