import { randomUUID } from 'node:crypto';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { NestNodeApplication } from '@nestjs/platform-node';
import type {
  AuthSessionResponse,
  HeadquartersDepartmentInspectorDto,
  HeadquartersFloorDto,
  HeadquartersOverviewDto
} from '@ch/contracts';
import { createDatabasePool, createDrizzleDb, type AppDatabase } from '@ch/database';
import {
  agentProfiles,
  departmentMembers,
  departments,
  organizations,
  projectMembers,
  projects,
  roles,
  tasks,
  userRoleAssignments,
  userSessions,
  users
} from '@ch/database/schema';
import { eq } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { executeOwnerBootstrap } from '../src/bootstrap/owner-bootstrap.js';
import { ValkeyService } from '../src/infrastructure/valkey/valkey.service.js';
import { createServerApp } from '../src/main.js';
import { PasswordService } from '../src/modules/identity-access/password.service.js';
import { TokenService } from '../src/modules/identity-access/token.service.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, '../../..');
const rootEnvPath = resolve(repoRoot, '.env');

if (existsSync(rootEnvPath)) {
  process.loadEnvFile(rootEnvPath);
}

const TEST_DB_NAME = 'ch_ai_corp_test_p14';
const OWNER_EMAIL = 'owner.p14@corp.local';
const OWNER_PASSWORD = 'OwnerStrongPassword!2026';

describe('Phase 1.4 Virtual Headquarters Real PostgreSQL 18 + Valkey 9 Integration', () => {
  let app: NestNodeApplication;
  let baseUrl: string;
  let db: AppDatabase;
  let adminPool: ReturnType<typeof createDatabasePool>;
  let testPool: ReturnType<typeof createDatabasePool>;

  let orgId: string;
  let ownerUserId: string;
  let ownerToken: string;
  let employeeToken: string;
  let employeeUserId: string;
  let deptManagerBToken: string;
  let orgBToken: string;

  let creativeDeptId: string;
  let marketingDeptId: string;
  let itDeptId: string;
  let emptyDeptId: string;

  async function loginAs(email: string, password: string): Promise<AuthSessionResponse> {
    const res = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
    if (res.status !== 200) {
      throw new Error(`Login failed for ${email}: status ${res.status}`);
    }
    return ((await res.json()) as { data: AuthSessionResponse }).data;
  }

  beforeAll(async () => {
    const baseUrlRaw = process.env.DATABASE_URL;
    if (!baseUrlRaw) {
      throw new Error('DATABASE_URL must be configured');
    }
    const parsed = new URL(baseUrlRaw);
    const maintenanceUrl = new URL(parsed.toString());
    maintenanceUrl.pathname = '/postgres';
    adminPool = createDatabasePool(maintenanceUrl.toString());

    const existing = await adminPool.query('SELECT 1 FROM pg_database WHERE datname = $1', [
      TEST_DB_NAME
    ]);
    if (existing.rowCount === 0) {
      await adminPool.query(`CREATE DATABASE ${TEST_DB_NAME}`);
    }

    const testDbUrl = new URL(parsed.toString());
    testDbUrl.pathname = `/${TEST_DB_NAME}`;
    process.env.DATABASE_URL = testDbUrl.toString();
    process.env.NODE_ENV = 'test';
    process.env.PORT = '4097';
    process.env.COOKIE_SECURE = 'false';

    testPool = createDatabasePool(testDbUrl.toString());
    db = createDrizzleDb(testPool);
    await migrate(db, { migrationsFolder: resolve(repoRoot, 'packages/database/migrations') });

    await testPool.query(`
      TRUNCATE TABLE
        task_file_links, project_file_links, file_assets, notifications, activity_events,
        task_comments, tasks, project_members, projects, audit_logs, agent_versions,
        agent_profiles, department_members, departments, user_role_assignments, user_sessions,
        user_preferences, users, role_permissions, roles, permissions, organizations
      CASCADE;
    `);

    app = await createServerApp();
    await app.listen(0, '127.0.0.1');
    const address = app.getHttpServer().address();
    if (!address || typeof address === 'string') {
      throw new Error('Failed to bind integration test port');
    }
    baseUrl = `http://127.0.0.1:${address.port}/api/v1`;

    const valkey = app.get(ValkeyService);
    await valkey.checkHealth();
    const client = valkey.getClient();
    const keys = await client.keys('ratelimit:auth:*');
    if (keys.length > 0) await client.del(...keys);

    const boot = await executeOwnerBootstrap(db, {
      email: OWNER_EMAIL,
      password: OWNER_PASSWORD,
      fullName: 'HQ Integration Owner'
    });
    orgId = boot.organizationId;
    ownerUserId = boot.userId;

    ownerToken = (await loginAs(OWNER_EMAIL, OWNER_PASSWORD)).accessToken;

    const deptRows = await db
      .select()
      .from(departments)
      .where(eq(departments.organizationId, orgId));

    creativeDeptId = deptRows.find((d) => d.code === 'DEPT-CREATIVE')!.id;
    marketingDeptId = deptRows.find((d) => d.code === 'DEPT-MARKETING')!.id;
    itDeptId = deptRows.find((d) => d.code === 'DEPT-IT')!.id;
    emptyDeptId = deptRows.find((d) => d.code === 'DEPT-CS')!.id;

    // Seed real AI agents inside Marketing (1 CONFIGURED, 1 DRAFT) so counts can be asserted
    await db.insert(agentProfiles).values([
      {
        organizationId: orgId,
        departmentId: marketingDeptId,
        code: 'MKT-STRATEGIST-01',
        name: 'Campaign Strategist Blueprint',
        jobTitle: 'Campaign Strategist',
        agentTier: 'SPECIALIST',
        configStatus: 'CONFIGURED',
        systemInstructionRef: 'prompts/mkt/strategist'
      },
      {
        organizationId: orgId,
        departmentId: marketingDeptId,
        code: 'MKT-COPY-01',
        name: 'Copywriter Blueprint',
        jobTitle: 'Copywriter',
        agentTier: 'SPECIALIST',
        configStatus: 'DRAFT',
        systemInstructionRef: 'prompts/mkt/copy'
      }
    ]);

    // Seed real projects & tasks inside Marketing (overdue -> ATTENTION_REQUIRED) and IT (IN_PROGRESS -> ACTIVE_WORK)
    const [mktProject] = await db
      .insert(projects)
      .values({
        organizationId: orgId,
        departmentId: marketingDeptId,
        code: 'MKT_HQ_01',
        name: 'Q4 Brand Campaign',
        ownerUserId,
        status: 'ACTIVE',
        priority: 'HIGH',
        createdByUserId: ownerUserId
      })
      .returning();

    const [itProject] = await db
      .insert(projects)
      .values({
        organizationId: orgId,
        departmentId: itDeptId,
        code: 'IT_HQ_01',
        name: 'Core Platform Upgrade',
        ownerUserId,
        status: 'ACTIVE',
        priority: 'NORMAL',
        createdByUserId: ownerUserId
      })
      .returning();

    await db.insert(tasks).values([
      {
        organizationId: orgId,
        projectId: mktProject!.id,
        departmentId: marketingDeptId,
        code: 'MKT_HQ_01-T1',
        title: 'Finalize Launch Brief',
        status: 'TODO',
        priority: 'URGENT',
        dueDate: new Date(Date.now() - 86_400_000), // overdue -> ATTENTION_REQUIRED
        createdByUserId: ownerUserId
      },
      {
        organizationId: orgId,
        projectId: itProject!.id,
        departmentId: itDeptId,
        code: 'IT_HQ_01-T1',
        title: 'Audit Query Performance',
        status: 'IN_PROGRESS',
        priority: 'NORMAL',
        createdByUserId: ownerUserId
      }
    ]);

    // Seed Employee (member ONLY of IT project, NOT Marketing) + Scoped Manager for Marketing (dept B) + Org Beta user
    const pwHash = await new PasswordService().hash('UserStrongPass!2026');
    const [empRole] = await db.select().from(roles).where(eq(roles.code, 'EMPLOYEE')).limit(1);
    const [mgrRole] = await db
      .select()
      .from(roles)
      .where(eq(roles.code, 'DEPARTMENT_MANAGER'))
      .limit(1);
    const [ownerRole] = await db
      .select()
      .from(roles)
      .where(eq(roles.code, 'COMPANY_OWNER'))
      .limit(1);

    const [emp] = await db
      .insert(users)
      .values({
        organizationId: orgId,
        email: 'emp.hq@corp.local',
        passwordHash: pwHash,
        fullName: 'HQ Employee',
        status: 'ACTIVE'
      })
      .returning();
    employeeUserId = emp!.id;
    await db.insert(userRoleAssignments).values({
      organizationId: orgId,
      userId: emp!.id,
      roleId: empRole!.id
    });
    await db.insert(projectMembers).values({
      organizationId: orgId,
      projectId: itProject!.id,
      userId: employeeUserId,
      role: 'CONTRIBUTOR',
      status: 'ACTIVE'
    });
    await db.insert(departmentMembers).values({
      departmentId: marketingDeptId,
      userId: ownerUserId,
      memberRole: 'LEAD'
    });

    const [mgrB] = await db
      .insert(users)
      .values({
        organizationId: orgId,
        email: 'mgr.mkt@corp.local',
        passwordHash: pwHash,
        fullName: 'Marketing Dept Manager',
        status: 'ACTIVE'
      })
      .returning();
    await db.insert(userRoleAssignments).values({
      organizationId: orgId,
      userId: mgrB!.id,
      roleId: mgrRole!.id,
      scopeType: 'DEPARTMENT',
      scopeDepartmentId: marketingDeptId
    });

    const [orgB] = await db
      .insert(organizations)
      .values({
        code: 'ORG-HQ-BETA',
        name: 'Beta HQ Corp',
        slug: 'beta-hq-corp',
        status: 'ACTIVE'
      })
      .returning();
    const [orgBUser] = await db
      .insert(users)
      .values({
        organizationId: orgB!.id,
        email: 'owner@beta-hq.local',
        passwordHash: pwHash,
        fullName: 'Beta Owner',
        status: 'ACTIVE'
      })
      .returning();
    await db.insert(userRoleAssignments).values({
      organizationId: orgB!.id,
      userId: orgBUser!.id,
      roleId: ownerRole!.id
    });

    employeeToken = (await loginAs('emp.hq@corp.local', 'UserStrongPass!2026')).accessToken;
    deptManagerBToken = (await loginAs('mgr.mkt@corp.local', 'UserStrongPass!2026')).accessToken;

    const [orgBSession] = await db
      .insert(userSessions)
      .values({
        organizationId: orgB!.id,
        userId: orgBUser!.id,
        refreshTokenHash: createHash('sha256').update('org-beta-hq-session').digest('hex'),
        tokenFamilyId: randomUUID(),
        expiresAt: new Date(Date.now() + 86_400_000)
      })
      .returning();
    orgBToken = (
      await app.get(TokenService).signAccessToken({
        sub: orgBUser!.id,
        orgId: orgB!.id,
        sessionId: orgBSession!.id
      })
    ).token;
  }, 60_000);

  afterAll(async () => {
    if (app) await app.close();
    if (testPool) await testPool.end();
    if (adminPool) await adminPool.end();
  });

  it('returns accurate unified Headquarters overview matching PostgreSQL 18 records, F10 Executive, F9 Reserved & authorized B1 health', async () => {
    const res = await fetch(`${baseUrl}/headquarters/overview`, {
      headers: { Authorization: `Bearer ${ownerToken}` }
    });
    expect(res.status).toBe(200);
    const data = ((await res.json()) as { data: HeadquartersOverviewDto }).data;

    expect(data.organization.name).toBe('CH AI CORPORATION');
    expect(data.floors.length).toBeGreaterThanOrEqual(11);

    const f10 = data.floors.find((f) => f.floorNumber === 10);
    expect(f10?.kind).toBe('EXECUTIVE');
    expect(data.executiveZone.humanExecutives.some((h) => h.fullName === 'HQ Integration Owner')).toBe(true);
    expect(data.executiveZone.executiveAgents.some((a) => a.code === 'EXEC-CEO')).toBe(true);

    const f9 = data.floors.find((f) => f.floorNumber === 9);
    expect(f9?.kind).toBe('RESERVED');
    expect(f9?.departments).toHaveLength(0);

    const f7 = data.floors.find((f) => f.floorNumber === 7);
    const marketing = f7?.departments.find((d) => d.departmentCode === 'DEPT-MARKETING');
    expect(marketing).toBeDefined();
    expect(marketing?.projectCount).toBe(1);
    expect(marketing?.overdueTasks).toBe(1);
    expect(marketing?.operationalStatus).toBe('ATTENTION_REQUIRED');
    // 2 seeded Marketing agents (CONFIGURED) + 2 newly inserted (1 CONFIGURED + 1 DRAFT)
    expect(marketing?.configuredWorkforceCount).toBe(3);
    expect(marketing?.draftWorkforceCount).toBe(1);

    const f6 = data.floors.find((f) => f.floorNumber === 6);
    const itDept = f6?.departments.find((d) => d.departmentCode === 'DEPT-IT');
    expect(itDept?.operationalStatus).toBe('ACTIVE_WORK');

    const f1 = data.floors.find((f) => f.floorNumber === 1);
    const csDept = f1?.departments.find((d) => d.departmentCode === 'DEPT-CS');
    expect(csDept?.operationalStatus).toBe('QUIET');
    expect(csDept?.projectCount).toBe(0);

    // Authorized owner gets high-level B1 telemetry without exposing connection strings or Temporal
    expect(data.infrastructure.authorized).toBe(true);
    expect(data.infrastructure.postgres?.pgvectorEnabled).toBe(true);
    expect(data.infrastructure.valkey?.status).toBe('up');
    const serializedInfra = JSON.stringify(data.infrastructure);
    expect(serializedInfra).not.toMatch(/postgres:\/\/|password|127\.0\.0\.1/i);
  });

  it('serves floor and department inspector summaries and handles disabled/missing departments properly', async () => {
    const floorRes = await fetch(`${baseUrl}/headquarters/floors/7`, {
      headers: { Authorization: `Bearer ${ownerToken}` }
    });
    expect(floorRes.status).toBe(200);
    const floor = ((await floorRes.json()) as { data: HeadquartersFloorDto }).data;
    expect(floor.departments[0]?.departmentId).toBe(marketingDeptId);

    const sumRes = await fetch(`${baseUrl}/headquarters/departments/${marketingDeptId}/summary`, {
      headers: { Authorization: `Bearer ${ownerToken}` }
    });
    expect(sumRes.status).toBe(200);
    const inspector = ((await sumRes.json()) as { data: HeadquartersDepartmentInspectorDto }).data;
    expect(inspector.summary.departmentCode).toBe('DEPT-MARKETING');
    expect(inspector.workforceAgents).toHaveLength(4);
    expect(inspector.workforceAgents.every((a) => ['DRAFT', 'CONFIGURED', 'DISABLED'].includes(a.configStatus))).toBe(true);

    // Non-existent department -> 404
    expect(
      (
        await fetch(`${baseUrl}/headquarters/departments/00000000-0000-7000-8000-999999999999/summary`, {
          headers: { Authorization: `Bearer ${ownerToken}` }
        })
      ).status
    ).toBe(404);

    // Deactivated department is omitted from building and summary returns 404
    const deactRes = await fetch(`${baseUrl}/departments/${creativeDeptId}/deactivate`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ownerToken}` }
    });
    expect(deactRes.status).toBe(200);

    expect(
      (
        await fetch(`${baseUrl}/headquarters/departments/${creativeDeptId}/summary`, {
          headers: { Authorization: `Bearer ${ownerToken}` }
        })
      ).status
    ).toBe(404);

    const afterOverviewRes = await fetch(`${baseUrl}/headquarters/overview`, {
      headers: { Authorization: `Bearer ${ownerToken}` }
    });
    const afterOverview = ((await afterOverviewRes.json()) as { data: HeadquartersOverviewDto }).data;
    const f8 = afterOverview.floors.find((f) => f.floorNumber === 8);
    expect(f8?.departments).toHaveLength(0);
  });

  it('enforces organization isolation, department scope authorization, and restricted B1 telemetry', async () => {
    // Scoped Marketing Manager sees ONLY Marketing in overview and cannot inspect IT/CS floor or summary
    const mgrOverviewRes = await fetch(`${baseUrl}/headquarters/overview`, {
      headers: { Authorization: `Bearer ${deptManagerBToken}` }
    });
    expect(mgrOverviewRes.status).toBe(200);
    const mgrOverview = ((await mgrOverviewRes.json()) as { data: HeadquartersOverviewDto }).data;
    expect(mgrOverview.totals.departmentCount).toBe(1);
    expect(mgrOverview.infrastructure.authorized).toBe(false);
    expect(mgrOverview.infrastructure.postgres).toBeNull();

    expect(
      (
        await fetch(`${baseUrl}/headquarters/departments/${itDeptId}/summary`, {
          headers: { Authorization: `Bearer ${deptManagerBToken}` }
        })
      ).status
    ).toBe(403);

    expect(
      (
        await fetch(`${baseUrl}/headquarters/floors/6`, {
          headers: { Authorization: `Bearer ${deptManagerBToken}` }
        })
      ).status
    ).toBe(403);

    // Employee without B1 admin privileges sees hidden infra (authorized: false) and sees ONLY projects they belong to (IT, NOT Marketing)
    const empOverviewRes = await fetch(`${baseUrl}/headquarters/overview`, {
      headers: { Authorization: `Bearer ${employeeToken}` }
    });
    expect(empOverviewRes.status).toBe(200);
    const empOverview = ((await empOverviewRes.json()) as { data: HeadquartersOverviewDto }).data;
    expect(empOverview.infrastructure.authorized).toBe(false);
    const mktForEmp = empOverview.floors
      .find((f) => f.floorNumber === 7)
      ?.departments.find((d) => d.departmentId === marketingDeptId);
    expect(mktForEmp?.projectCount).toBe(0);
    expect(mktForEmp?.overdueTasks).toBe(0);

    const itForEmp = empOverview.floors
      .find((f) => f.floorNumber === 6)
      ?.departments.find((d) => d.departmentId === itDeptId);
    expect(itForEmp?.projectCount).toBe(1);
    expect(itForEmp?.operationalStatus).toBe('ACTIVE_WORK');

    // Cross-org isolation: ORG-BETA owner gets 404 on primary org departments & sees 0 departments in their empty org
    expect(
      (
        await fetch(`${baseUrl}/headquarters/departments/${emptyDeptId}/summary`, {
          headers: { Authorization: `Bearer ${orgBToken}` }
        })
      ).status
    ).toBe(404);
  });
});
