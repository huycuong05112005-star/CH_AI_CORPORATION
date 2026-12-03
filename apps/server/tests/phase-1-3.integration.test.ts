import { randomUUID } from 'node:crypto';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { NestNodeApplication } from '@nestjs/platform-node';
import type {
  ActivityEventDto,
  AuthSessionResponse,
  DashboardOverviewDto,
  DepartmentDto,
  DepartmentOverviewDto,
  FileAssetDto,
  NotificationDto,
  ProjectDto,
  ProjectMemberDto,
  TaskCommentDto,
  TaskDto
} from '@ch/contracts';
import { createDatabasePool, createDrizzleDb, type AppDatabase } from '@ch/database';
import {
  agentProfiles,
  departmentMembers,
  departments,
  organizations,
  roles,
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

const TEST_DB_NAME = 'ch_ai_corp_test_p13';
const OWNER_EMAIL = 'owner.p13@corp.local';
const OWNER_PASSWORD = 'OwnerStrongPassword!2026';

describe('Phase 1.3 Real PostgreSQL 18 + Valkey 9 Enterprise Workspace Integration', () => {
  let app: NestNodeApplication;
  let baseUrl: string;
  let db: AppDatabase;
  let adminPool: ReturnType<typeof createDatabasePool>;
  let testPool: ReturnType<typeof createDatabasePool>;

  let orgId: string;
  let ownerToken: string;
  let employeeToken: string;
  let employeeUserId: string;
  let otherEmployeeToken: string;
  let deptManagerBToken: string;
  let viewerToken: string;
  let viewerUserId: string;
  let orgBToken: string;

  let deptAId: string;
  let deptBId: string;
  let execAgentId: string;
  let projectId: string;
  let projectVersion: number;
  let privateProjectId: string;
  let taskId: string;
  let taskVersion: number;
  let uploadedFileId: string;

  async function loginAs(email: string, password: string): Promise<AuthSessionResponse> {
    const res = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
    if (res.status !== 200) {
      throw new Error(`Login failed for ${email}: status ${res.status}`);
    }
    const body = (await res.json()) as { success: true; data: AuthSessionResponse };
    return body.data;
  }

  beforeAll(async () => {
    const baseUrlRaw = process.env.DATABASE_URL;
    if (!baseUrlRaw) {
      throw new Error('DATABASE_URL must be configured via environment or .env');
    }
    const parsed = new URL(baseUrlRaw);

    const maintenanceUrl = new URL(parsed.toString());
    maintenanceUrl.pathname = '/postgres';
    adminPool = createDatabasePool(maintenanceUrl.toString());

    const existing = await adminPool.query(
      'SELECT 1 FROM pg_database WHERE datname = $1',
      [TEST_DB_NAME]
    );
    if (existing.rowCount === 0) {
      await adminPool.query(`CREATE DATABASE ${TEST_DB_NAME}`);
    }

    const testDbUrl = new URL(parsed.toString());
    testDbUrl.pathname = `/${TEST_DB_NAME}`;
    process.env.DATABASE_URL = testDbUrl.toString();
    process.env.NODE_ENV = 'test';
    process.env.PORT = '4098';
    process.env.COOKIE_SECURE = 'false';

    testPool = createDatabasePool(testDbUrl.toString());
    db = createDrizzleDb(testPool);

    await migrate(db, {
      migrationsFolder: resolve(repoRoot, 'packages/database/migrations')
    });

    await testPool.query(`
      TRUNCATE TABLE
        task_file_links,
        project_file_links,
        file_assets,
        notifications,
        activity_events,
        task_comments,
        tasks,
        project_members,
        projects,
        audit_logs,
        agent_versions,
        agent_profiles,
        department_members,
        departments,
        user_role_assignments,
        user_sessions,
        user_preferences,
        users,
        role_permissions,
        roles,
        permissions,
        organizations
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

    // Bootstrap owner + seed roles/departments/exec agents
    const boot = await executeOwnerBootstrap(db, {
      email: OWNER_EMAIL,
      password: OWNER_PASSWORD,
      fullName: 'Phase 1.3 Owner'
    });
    orgId = boot.organizationId;

    const ownerSession = await loginAs(OWNER_EMAIL, OWNER_PASSWORD);
    ownerToken = ownerSession.accessToken;

    const deptRes = await fetch(`${baseUrl}/departments`, {
      headers: { Authorization: `Bearer ${ownerToken}` }
    });
    const depts = ((await deptRes.json()) as { data: DepartmentDto[] }).data;
    deptAId = depts[0]!.id;
    deptBId = depts[1]!.id;

    const [agentRow] = await db
      .select({ id: agentProfiles.id })
      .from(agentProfiles)
      .where(eq(agentProfiles.organizationId, orgId))
      .limit(1);
    execAgentId = agentRow!.id;

    // Seed Employee A, Employee B (non-member), Dept Manager B, Viewer, and Org B user
    const pwHash = await new PasswordService().hash('UserStrongPass!2026');
    const [empRole] = await db.select().from(roles).where(eq(roles.code, 'EMPLOYEE')).limit(1);
    const [mgrRole] = await db
      .select()
      .from(roles)
      .where(eq(roles.code, 'DEPARTMENT_MANAGER'))
      .limit(1);
    const [viewerRole] = await db.select().from(roles).where(eq(roles.code, 'VIEWER')).limit(1);
    const [ownerRole] = await db
      .select()
      .from(roles)
      .where(eq(roles.code, 'COMPANY_OWNER'))
      .limit(1);

    const [empA] = await db
      .insert(users)
      .values({
        organizationId: orgId,
        email: 'employee.a@corp.local',
        passwordHash: pwHash,
        fullName: 'Employee Alpha',
        status: 'ACTIVE'
      })
      .returning();
    employeeUserId = empA!.id;
    await db.insert(userRoleAssignments).values({
      organizationId: orgId,
      userId: empA!.id,
      roleId: empRole!.id
    });
    await db.insert(departmentMembers).values({
      departmentId: deptAId,
      userId: empA!.id,
      memberRole: 'MEMBER'
    });

    const [empB] = await db
      .insert(users)
      .values({
        organizationId: orgId,
        email: 'employee.b@corp.local',
        passwordHash: pwHash,
        fullName: 'Employee Beta',
        status: 'ACTIVE'
      })
      .returning();
    await db.insert(userRoleAssignments).values({
      organizationId: orgId,
      userId: empB!.id,
      roleId: empRole!.id
    });

    const [mgrB] = await db
      .insert(users)
      .values({
        organizationId: orgId,
        email: 'manager.b@corp.local',
        passwordHash: pwHash,
        fullName: 'Manager Dept B',
        status: 'ACTIVE'
      })
      .returning();
    await db.insert(userRoleAssignments).values({
      organizationId: orgId,
      userId: mgrB!.id,
      roleId: mgrRole!.id,
      scopeType: 'DEPARTMENT',
      scopeDepartmentId: deptBId
    });

    const [viewer] = await db
      .insert(users)
      .values({
        organizationId: orgId,
        email: 'viewer.p13@corp.local',
        passwordHash: pwHash,
        fullName: 'Viewer Account',
        status: 'ACTIVE'
      })
      .returning();
    viewerUserId = viewer!.id;
    await db.insert(userRoleAssignments).values({
      organizationId: orgId,
      userId: viewer!.id,
      roleId: viewerRole!.id
    });

    // Org B tenant isolation test user
    const [orgB] = await db
      .insert(organizations)
      .values({
        code: 'ORG-BETA',
        name: 'Beta Corp',
        slug: 'beta-corp',
        status: 'ACTIVE'
      })
      .returning();
    const [orgBUser] = await db
      .insert(users)
      .values({
        organizationId: orgB!.id,
        email: 'owner@beta.local',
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

    employeeToken = (await loginAs('employee.a@corp.local', 'UserStrongPass!2026')).accessToken;
    otherEmployeeToken = (await loginAs('employee.b@corp.local', 'UserStrongPass!2026')).accessToken;
    deptManagerBToken = (await loginAs('manager.b@corp.local', 'UserStrongPass!2026')).accessToken;
    viewerToken = (await loginAs('viewer.p13@corp.local', 'UserStrongPass!2026')).accessToken;

    // Issue valid session + JWT directly for ORG-BETA user to test multi-org isolation
    const [orgBSession] = await db
      .insert(userSessions)
      .values({
        organizationId: orgB!.id,
        userId: orgBUser!.id,
        refreshTokenHash: createHash('sha256').update('org-beta-session').digest('hex'),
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

  it('creates, updates with optimistic locking, manages human members, and prevents AI agent membership', async () => {
    const createRes = await fetch(`${baseUrl}/projects`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        code: 'PRJ_ALPHA',
        name: 'Alpha Corporate Initiative',
        summary: 'Real Phase 1.3 operational rollout',
        departmentId: deptAId,
        status: 'ACTIVE',
        priority: 'HIGH'
      })
    });
    expect(createRes.status).toBe(201);
    const created = ((await createRes.json()) as { data: ProjectDto }).data;
    projectId = created.id;
    projectVersion = created.version;
    expect(created.stats?.progressPercent).toBe(0);

    // Duplicate project code -> 409
    const dupRes = await fetch(`${baseUrl}/projects`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        code: 'PRJ_ALPHA',
        name: 'Duplicate',
        departmentId: deptAId
      })
    });
    expect(dupRes.status).toBe(409);

    // Update project -> version increments
    const patchRes = await fetch(`${baseUrl}/projects/${projectId}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        name: 'Alpha Corporate Rollout',
        version: projectVersion
      })
    });
    expect(patchRes.status).toBe(200);
    const updated = ((await patchRes.json()) as { data: ProjectDto }).data;
    projectVersion = updated.version;
    expect(projectVersion).toBe(2);

    // Stale optimistic version -> 409
    const staleRes = await fetch(`${baseUrl}/projects/${projectId}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ name: 'Stale', version: 1 })
    });
    expect(staleRes.status).toBe(409);

    // Reject adding AI Agent UUID as human project member -> 400
    const aiMemberRes = await fetch(`${baseUrl}/projects/${projectId}/members`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ userId: execAgentId, role: 'CONTRIBUTOR' })
    });
    expect(aiMemberRes.status).toBe(400);

    // Add Employee A + Viewer to project
    const addEmpRes = await fetch(`${baseUrl}/projects/${projectId}/members`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ userId: employeeUserId, role: 'CONTRIBUTOR' })
    });
    expect(addEmpRes.status).toBe(201);
    const members = ((await addEmpRes.json()) as { data: ProjectMemberDto[] }).data;
    expect(members.some((m) => m.userId === employeeUserId)).toBe(true);

    await fetch(`${baseUrl}/projects/${projectId}/members`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ userId: viewerUserId, role: 'PROJECT_VIEWER' })
    });
  });

  it('creates tasks, subtasks, enforces assignment/transition/reopen rules, and persists comments', async () => {
    // Reject assigning task to AI Agent -> 400
    const aiAssignRes = await fetch(`${baseUrl}/tasks`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        projectId,
        title: 'Invalid AI Assignment',
        assigneeUserId: execAgentId
      })
    });
    expect(aiAssignRes.status).toBe(400);

    // Create real human-assigned task -> 201 + notification + activity
    const createTaskRes = await fetch(`${baseUrl}/tasks`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        projectId,
        title: 'Build Enterprise SOP',
        priority: 'HIGH',
        status: 'TODO',
        assigneeUserId: employeeUserId,
        dueDate: new Date(Date.now() - 86_400_000).toISOString() // Yesterday -> overdue
      })
    });
    expect(createTaskRes.status).toBe(201);
    const createdTask = ((await createTaskRes.json()) as { data: TaskDto }).data;
    taskId = createdTask.id;
    taskVersion = createdTask.version;

    // Create Subtask
    const subRes = await fetch(`${baseUrl}/tasks`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        projectId,
        parentTaskId: taskId,
        title: 'Verify Subtask Checklist'
      })
    });
    expect(subRes.status).toBe(201);
    const subtask = ((await subRes.json()) as { data: TaskDto }).data;

    // Prevent circular hierarchy (setting taskId parent to its own child subtask.id) -> 400
    const circularRes = await fetch(`${baseUrl}/tasks/${taskId}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ parentTaskId: subtask.id, version: taskVersion })
    });
    expect(circularRes.status).toBe(400);

    // Reject direct TODO -> DONE skip -> 400
    const badTransition = await fetch(`${baseUrl}/tasks/${taskId}/status`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${employeeToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ status: 'DONE', version: taskVersion })
    });
    expect(badTransition.status).toBe(400);

    // Valid transitions: TODO -> IN_PROGRESS -> DONE
    const toProg = await fetch(`${baseUrl}/tasks/${taskId}/status`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${employeeToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ status: 'IN_PROGRESS', version: taskVersion })
    });
    expect(toProg.status).toBe(200);
    taskVersion = ((await toProg.json()) as { data: TaskDto }).data.version;

    const toDone = await fetch(`${baseUrl}/tasks/${taskId}/status`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${employeeToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ status: 'DONE', version: taskVersion })
    });
    expect(toDone.status).toBe(200);
    taskVersion = ((await toDone.json()) as { data: TaskDto }).data.version;

    // Direct DONE -> IN_PROGRESS blocked without /reopen -> 400
    const bypassReopen = await fetch(`${baseUrl}/tasks/${taskId}/status`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ status: 'IN_PROGRESS', version: taskVersion })
    });
    expect(bypassReopen.status).toBe(400);

    // Explicit /reopen with reason -> 200 (IN_PROGRESS)
    const reopenRes = await fetch(`${baseUrl}/tasks/${taskId}/reopen`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ reason: 'Review follow-up needed', version: taskVersion })
    });
    expect(reopenRes.status).toBe(200);
    const reopened = ((await reopenRes.json()) as { data: TaskDto }).data;
    expect(reopened.status).toBe('IN_PROGRESS');
    taskVersion = reopened.version;

    // Comment add + non-author edit forbidden (403)
    const commentRes = await fetch(`${baseUrl}/tasks/${taskId}/comments`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${employeeToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ content: 'Updated deliverables and <script>alert(1)</script> safe.' })
    });
    expect(commentRes.status).toBe(201);
    const createdComment = ((await commentRes.json()) as { data: TaskCommentDto }).data;

    const forbiddenEdit = await fetch(
      `${baseUrl}/tasks/${taskId}/comments/${createdComment.id}`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${ownerToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ content: 'Tampered comment' })
      }
    );
    expect(forbiddenEdit.status).toBe(403);
  });

  it('uploads valid deliverables, enforces SHA-256 download, blocks executables, and enforces file security', async () => {
    // Reject executable MZ spoofed as .pdf
    const badForm = new FormData();
    badForm.append(
      'file',
      new Blob(['MZ\x90\x00exe-content'], { type: 'application/pdf' }),
      'trojan.pdf'
    );
    const spoofRes = await fetch(`${baseUrl}/projects/${projectId}/files`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${employeeToken}` },
      body: badForm
    });
    expect(spoofRes.status).toBe(400);

    // Valid text deliverable on task
    const content = 'CH AI CORPORATION Deliverable Report v1\nVerified PostgreSQL 18.\n';
    const expectedHash = createHash('sha256').update(content).digest('hex');
    const goodForm = new FormData();
    goodForm.append('file', new Blob([content], { type: 'text/plain' }), 'deliverable.txt');

    const uploadRes = await fetch(`${baseUrl}/tasks/${taskId}/files`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${employeeToken}` },
      body: goodForm
    });
    expect(uploadRes.status).toBe(201);
    const uploaded = ((await uploadRes.json()) as { data: FileAssetDto }).data;
    uploadedFileId = uploaded.id;
    expect(uploaded.sha256Checksum).toBe(expectedHash);
    expect(uploaded.avScanStatus).toBe('NOT_INTEGRATED');

    // Authorized download verifies exact bytes + security/integrity headers
    const downloadRes = await fetch(`${baseUrl}/files/${uploadedFileId}/download`, {
      headers: { Authorization: `Bearer ${viewerToken}` }
    });
    expect(downloadRes.status).toBe(200);
    expect(downloadRes.headers.get('x-content-type-options')).toBe('nosniff');
    expect(downloadRes.headers.get('x-content-sha256')).toBe(expectedHash);
    expect(await downloadRes.text()).toBe(content);

    // Unenrolled employee, dept manager outside scope, & cross-org blocked from metadata/downloading
    expect(
      (
        await fetch(`${baseUrl}/files/${uploadedFileId}`, {
          headers: { Authorization: `Bearer ${otherEmployeeToken}` }
        })
      ).status
    ).toBe(403);

    expect(
      (
        await fetch(`${baseUrl}/files/${uploadedFileId}/download`, {
          headers: { Authorization: `Bearer ${otherEmployeeToken}` }
        })
      ).status
    ).toBe(403);

    expect(
      (
        await fetch(`${baseUrl}/files/${uploadedFileId}/download`, {
          headers: { Authorization: `Bearer ${deptManagerBToken}` }
        })
      ).status
    ).toBe(403);

    expect(
      (
        await fetch(`${baseUrl}/files/${uploadedFileId}`, {
          headers: { Authorization: `Bearer ${orgBToken}` }
        })
      ).status
    ).toBe(404);

    expect(
      (
        await fetch(`${baseUrl}/files/${uploadedFileId}/download`, {
          headers: { Authorization: `Bearer ${orgBToken}` }
        })
      ).status
    ).toBe(404);
  });

  it('delivers private notifications, department workspace, activity feed, and real dashboard aggregates', async () => {
    // Employee checks private notifications created by assignment/project membership
    const unreadRes = await fetch(`${baseUrl}/notifications/unread-count`, {
      headers: { Authorization: `Bearer ${employeeToken}` }
    });
    expect(unreadRes.status).toBe(200);
    const unreadBody = ((await unreadRes.json()) as { data: { unreadCount: number } }).data;
    expect(unreadBody.unreadCount).toBeGreaterThanOrEqual(2);

    const listNotifRes = await fetch(`${baseUrl}/notifications?limit=10`, {
      headers: { Authorization: `Bearer ${employeeToken}` }
    });
    const notifList = ((await listNotifRes.json()) as { data: NotificationDto[] }).data;
    const firstNotifId = notifList[0]!.id;

    // Owner CANNOT read Employee's private notification -> 404
    expect(
      (
        await fetch(`${baseUrl}/notifications/${firstNotifId}`, {
          headers: { Authorization: `Bearer ${ownerToken}` }
        })
      ).status
    ).toBe(404);

    // Mark read works cleanly
    const markRes = await fetch(`${baseUrl}/notifications/${firstNotifId}/read`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${employeeToken}` }
    });
    expect(markRes.status).toBe(200);
    expect(((await markRes.json()) as { data: NotificationDto }).data.readAt).toBeTruthy();

    // Department Workspace Overview + Workforce honest status
    const deptOverviewRes = await fetch(`${baseUrl}/departments/${deptAId}/overview`, {
      headers: { Authorization: `Bearer ${ownerToken}` }
    });
    expect(deptOverviewRes.status).toBe(200);
    const deptOverview = ((await deptOverviewRes.json()) as { data: DepartmentOverviewDto }).data;
    expect(deptOverview.projectCount).toBe(1);
    expect(deptOverview.totalTasks).toBe(2);
    expect(deptOverview.overdueTasks).toBe(1);

    // Executive Dashboard aggregates match real SQL counts
    const dashRes = await fetch(`${baseUrl}/dashboard/overview`, {
      headers: { Authorization: `Bearer ${ownerToken}` }
    });
    expect(dashRes.status).toBe(200);
    const dash = ((await dashRes.json()) as { data: DashboardOverviewDto }).data;
    expect(dash.projectSummary.totalProjects).toBe(1);
    expect(dash.taskSummary.totalTasks).toBe(2);
    expect(dash.taskSummary.overdueTasks).toBe(1);

    // Activity feed recorded all real operations
    const actRes = await fetch(`${baseUrl}/activity?limit=20`, {
      headers: { Authorization: `Bearer ${ownerToken}` }
    });
    expect(actRes.status).toBe(200);
    const acts = ((await actRes.json()) as { data: ActivityEventDto[] }).data;
    expect(acts.some((a) => a.eventType === 'PROJECT_CREATED')).toBe(true);
    expect(acts.some((a) => a.eventType === 'TASK_REOPENED')).toBe(true);
    expect(acts.some((a) => a.eventType === 'FILE_ATTACHED')).toBe(true);
  });

  it('enforces negative RBAC, private project isolation, department boundaries, and cross-org isolation', async () => {
    // Create private project in Dept A with no Employee B or Dept B Manager membership
    const privRes = await fetch(`${baseUrl}/projects`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        code: 'PRJ_PRIVATE',
        name: 'Private Owner Project',
        departmentId: deptAId
      })
    });
    expect(privRes.status).toBe(201);
    privateProjectId = ((await privRes.json()) as { data: ProjectDto }).data.id;

    // Non-member Employee B denied reading private project (403)
    expect(
      (
        await fetch(`${baseUrl}/projects/${privateProjectId}`, {
          headers: { Authorization: `Bearer ${otherEmployeeToken}` }
        })
      ).status
    ).toBe(403);

    // Dept B Manager denied creating or reading project inside Dept A (403)
    expect(
      (
        await fetch(`${baseUrl}/projects/${privateProjectId}`, {
          headers: { Authorization: `Bearer ${deptManagerBToken}` }
        })
      ).status
    ).toBe(403);

    expect(
      (
        await fetch(`${baseUrl}/projects`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${deptManagerBToken}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            code: 'PRJ_BREACH',
            name: 'Cross Dept Breach',
            departmentId: deptAId
          })
        })
      ).status
    ).toBe(403);

    // Viewer denied creating project, creating task, or archiving
    expect(
      (
        await fetch(`${baseUrl}/projects`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${viewerToken}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ code: 'V1', name: 'Viewer Try', departmentId: deptAId })
        })
      ).status
    ).toBe(403);

    expect(
      (
        await fetch(`${baseUrl}/tasks`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${viewerToken}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ projectId, title: 'Viewer Task Try' })
        })
      ).status
    ).toBe(403);

    // Cross-org isolation returns 404 across projects, tasks, departments, files, notifications, comments
    expect(
      (
        await fetch(`${baseUrl}/projects/${projectId}`, {
          headers: { Authorization: `Bearer ${orgBToken}` }
        })
      ).status
    ).toBe(404);

    expect(
      (
        await fetch(`${baseUrl}/tasks/${taskId}`, {
          headers: { Authorization: `Bearer ${orgBToken}` }
        })
      ).status
    ).toBe(404);

    expect(
      (
        await fetch(`${baseUrl}/departments/${deptAId}/overview`, {
          headers: { Authorization: `Bearer ${orgBToken}` }
        })
      ).status
    ).toBe(404);

    expect(
      (
        await fetch(`${baseUrl}/tasks/${taskId}/comments`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${orgBToken}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ content: 'Cross-org IDOR comment attempt' })
        })
      ).status
    ).toBe(404);

    expect(
      (
        await fetch(`${baseUrl}/files/${uploadedFileId}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${orgBToken}` }
        })
      ).status
    ).toBe(404);

    // Department B Manager querying Department A workspace never receives Dept A private projects/tasks/activities
    const deptMgrOverviewRes = await fetch(`${baseUrl}/departments/${deptAId}/overview`, {
      headers: { Authorization: `Bearer ${deptManagerBToken}` }
    });
    expect(deptMgrOverviewRes.status).toBe(200);
    const deptMgrOverview = (
      (await deptMgrOverviewRes.json()) as { data: DepartmentOverviewDto }
    ).data;
    expect(deptMgrOverview.projectCount).toBe(0);
    expect(deptMgrOverview.totalTasks).toBe(0);
    expect(deptMgrOverview.recentActivities).toHaveLength(0);

    const deptMgrProjectsRes = await fetch(`${baseUrl}/departments/${deptAId}/projects`, {
      headers: { Authorization: `Bearer ${deptManagerBToken}` }
    });
    expect(deptMgrProjectsRes.status).toBe(200);
    expect(((await deptMgrProjectsRes.json()) as { data: ProjectDto[] }).data).toHaveLength(0);

    // Direct Projects/Tasks list filtered to Dept A is explicitly rejected with 403 for Dept B Manager
    expect(
      (
        await fetch(`${baseUrl}/projects?departmentId=${deptAId}`, {
          headers: { Authorization: `Bearer ${deptManagerBToken}` }
        })
      ).status
    ).toBe(403);
    expect(
      (
        await fetch(`${baseUrl}/tasks?departmentId=${deptAId}`, {
          headers: { Authorization: `Bearer ${deptManagerBToken}` }
        })
      ).status
    ).toBe(403);

    // Employee granted ONLY PROJECT_VIEWER membership on privateProjectId cannot write tasks or comment (ABAC guard)
    const addReadOnlyMember = await fetch(`${baseUrl}/projects/${privateProjectId}/members`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ userId: employeeUserId, role: 'PROJECT_VIEWER' })
    });
    expect(addReadOnlyMember.status).toBe(201);

    expect(
      (
        await fetch(`${baseUrl}/tasks`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${employeeToken}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            projectId: privateProjectId,
            title: 'PROJECT_VIEWER Write Breach'
          })
        })
      ).status
    ).toBe(403);

    // Non-member Employee B denied creating task, commenting, or reading task activity -> 403
    expect(
      (
        await fetch(`${baseUrl}/tasks/${taskId}/comments`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${otherEmployeeToken}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ content: 'Outsider comment attempt' })
        })
      ).status
    ).toBe(403);

    expect(
      (
        await fetch(`${baseUrl}/tasks/${taskId}/activity`, {
          headers: { Authorization: `Bearer ${otherEmployeeToken}` }
        })
      ).status
    ).toBe(403);

    // Contributor denied managing members or archiving project -> 403
    expect(
      (
        await fetch(`${baseUrl}/projects/${projectId}/archive`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${employeeToken}` }
        })
      ).status
    ).toBe(403);

    // Delete file & archive private project cleanly, then verify archived project rejects new uploads
    const delFileRes = await fetch(`${baseUrl}/files/${uploadedFileId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${ownerToken}` }
    });
    expect(delFileRes.status).toBe(200);

    const archiveRes = await fetch(`${baseUrl}/projects/${privateProjectId}/archive`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ownerToken}` }
    });
    expect(archiveRes.status).toBe(200);
    expect(((await archiveRes.json()) as { data: ProjectDto }).data.status).toBe('ARCHIVED');

    const archivedForm = new FormData();
    archivedForm.append('file', new Blob(['blocked'], { type: 'text/plain' }), 'archived.txt');
    expect(
      (
        await fetch(`${baseUrl}/projects/${privateProjectId}/files`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${ownerToken}` },
          body: archivedForm
        })
      ).status
    ).toBe(400);
  });
});
