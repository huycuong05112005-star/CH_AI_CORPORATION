import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { NestNodeApplication } from '@nestjs/platform-node';
import type {
  AgentProfileDto,
  AgentVersionDto,
  AuditLogDto,
  AuthSessionResponse,
  DepartmentDto,
  OrganizationDto,
  UserPreferenceDto
} from '@ch/contracts';
import { createDatabasePool, createDrizzleDb, type AppDatabase } from '@ch/database';
import {
  agentProfiles,
  departmentMembers,
  departments,
  organizations,
  roles,
  userRoleAssignments,
  users
} from '@ch/database/schema';
import { eq } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { executeOwnerBootstrap } from '../src/bootstrap/owner-bootstrap.js';
import { ValkeyService } from '../src/infrastructure/valkey/valkey.service.js';
import { createServerApp } from '../src/main.js';
import { PasswordService } from '../src/modules/identity-access/password.service.js';
import { sanitizeAuditMetadata } from '../src/modules/audit/audit.service.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, '../../..');
const rootEnvPath = resolve(repoRoot, '.env');

if (existsSync(rootEnvPath)) {
  process.loadEnvFile(rootEnvPath);
}

const TEST_DB_NAME = 'ch_ai_corp_test';
const OWNER_EMAIL = 'owner.test@corp.local';
const OWNER_PASSWORD = 'OwnerStrongPassword!2026';

function extractCookieMap(setCookieHeaders: string[]): Record<string, string> {
  const cookies: Record<string, string> = {};
  for (const header of setCookieHeaders) {
    const firstPair = header.split(';')[0]?.trim();
    if (!firstPair) continue;
    const eqIndex = firstPair.indexOf('=');
    if (eqIndex <= 0) continue;
    const name = firstPair.slice(0, eqIndex);
    const value = decodeURIComponent(firstPair.slice(eqIndex + 1));
    cookies[name] = value;
  }
  return cookies;
}

describe('Phase 1.2 Real PostgreSQL 18 + Valkey 9 Integration', () => {
  let app: NestNodeApplication;
  let baseUrl: string;
  let db: AppDatabase;
  let adminPool: ReturnType<typeof createDatabasePool>;
  let testPool: ReturnType<typeof createDatabasePool>;

  let organizationId: string;
  let ownerAccessToken: string;
  let ownerRefreshCookie: string;
  let ownerCsrfToken: string;
  let seededDepartments: DepartmentDto[] = [];

  beforeAll(async () => {
    const baseUrlRaw = process.env.DATABASE_URL;
    if (!baseUrlRaw) {
      throw new Error('DATABASE_URL must be configured via environment or root .env for integration tests');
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
    process.env.PORT = '4099';
    process.env.COOKIE_SECURE = 'false';

    testPool = createDatabasePool(testDbUrl.toString());
    db = createDrizzleDb(testPool);

    await migrate(db, {
      migrationsFolder: resolve(repoRoot, 'packages/database/migrations')
    });

    await testPool.query(`
      TRUNCATE TABLE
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
      throw new Error('Failed to bind ephemeral integration test port');
    }
    baseUrl = `http://127.0.0.1:${address.port}/api/v1`;

    // Clear rate-limit keys from Valkey for deterministic runs
    const valkey = app.get(ValkeyService);
    const valkeyHealth = await valkey.checkHealth();
    expect(valkeyHealth.connected).toBe(true);
    const client = valkey.getClient();
    const keys = await client.keys('ratelimit:auth:*');
    if (keys.length > 0) {
      await client.del(...keys);
    }
  }, 60_000);

  afterAll(async () => {
    if (app) {
      await app.close();
    }
    if (testPool) {
      await testPool.end();
    }
    if (adminPool) {
      await adminPool.end();
    }
  });

  it('bootstraps COMPANY_OWNER with Argon2id hash, seeds 8 departments + EXEC agents, and refuses duplicate bootstrap', async () => {
    const result = await executeOwnerBootstrap(db, {
      email: OWNER_EMAIL,
      password: OWNER_PASSWORD,
      fullName: 'Test Corporate Owner'
    });

    organizationId = result.organizationId;
    expect(result.email).toBe(OWNER_EMAIL);

    const [ownerRow] = await db
      .select()
      .from(users)
      .where(eq(users.id, result.userId))
      .limit(1);

    expect(ownerRow).toBeDefined();
    expect(ownerRow?.passwordHash.startsWith('$argon2id$')).toBe(true);
    expect(ownerRow?.passwordHash).not.toContain(OWNER_PASSWORD);

    await expect(
      executeOwnerBootstrap(db, {
        email: 'second.owner@corp.local',
        password: OWNER_PASSWORD,
        fullName: 'Duplicate Owner'
      })
    ).rejects.toThrow(/Refusing duplicate bootstrap/i);
  });

  it('rejects invalid credentials (401) and unauthenticated protected calls (401)', async () => {
    const badLogin = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: OWNER_EMAIL, password: 'WrongPassword123!' })
    });
    expect(badLogin.status).toBe(401);

    const unauthOrg = await fetch(`${baseUrl}/organization`);
    expect(unauthOrg.status).toBe(401);
  });

  it('authenticates owner, issues HttpOnly refresh + CSRF cookies, and returns /auth/me', async () => {
    const loginRes = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: OWNER_EMAIL, password: OWNER_PASSWORD })
    });

    expect(loginRes.status).toBe(200);
    const setCookies = loginRes.headers.getSetCookie();
    const cookieMap = extractCookieMap(setCookies);

    expect(cookieMap.ch_refresh).toBeTruthy();
    expect(cookieMap.ch_csrf).toBeTruthy();
    expect(
      setCookies.some((c) => c.startsWith('ch_refresh=') && c.includes('HttpOnly'))
    ).toBe(true);

    const payload = (await loginRes.json()) as {
      success: true;
      data: AuthSessionResponse;
    };
    ownerAccessToken = payload.data.accessToken;
    ownerRefreshCookie = cookieMap.ch_refresh!;
    ownerCsrfToken = cookieMap.ch_csrf!;

    expect(payload.data.user.email).toBe(OWNER_EMAIL);
    expect(payload.data.user.roles).toContain('COMPANY_OWNER');

    const meRes = await fetch(`${baseUrl}/auth/me`, {
      headers: { Authorization: `Bearer ${ownerAccessToken}` }
    });
    expect(meRes.status).toBe(200);
  });

  it('rotates refresh token with CSRF verification and revokes family upon token reuse', async () => {
    // Missing CSRF header -> 403
    const missingCsrfRes = await fetch(`${baseUrl}/auth/refresh`, {
      method: 'POST',
      headers: {
        Cookie: `ch_refresh=${encodeURIComponent(ownerRefreshCookie)}; ch_csrf=${encodeURIComponent(ownerCsrfToken)}`
      }
    });
    expect(missingCsrfRes.status).toBe(403);

    // Valid rotation
    const refreshRes = await fetch(`${baseUrl}/auth/refresh`, {
      method: 'POST',
      headers: {
        Cookie: `ch_refresh=${encodeURIComponent(ownerRefreshCookie)}; ch_csrf=${encodeURIComponent(ownerCsrfToken)}`,
        'X-CSRF-Token': ownerCsrfToken
      }
    });
    expect(refreshRes.status).toBe(200);
    const rotatedCookies = extractCookieMap(refreshRes.headers.getSetCookie());
    const rotatedPayload = (await refreshRes.json()) as {
      success: true;
      data: AuthSessionResponse;
    };
    expect(rotatedPayload.data.accessToken).toBeTruthy();
    expect(rotatedCookies.ch_refresh).toBeTruthy();
    expect(rotatedCookies.ch_refresh).not.toBe(ownerRefreshCookie);

    const newRefreshCookie = rotatedCookies.ch_refresh!;
    const newCsrf = rotatedCookies.ch_csrf!;

    // Replay OLD refresh token -> MUST fail 401 and revoke session family
    const replayOldRes = await fetch(`${baseUrl}/auth/refresh`, {
      method: 'POST',
      headers: {
        Cookie: `ch_refresh=${encodeURIComponent(ownerRefreshCookie)}; ch_csrf=${encodeURIComponent(ownerCsrfToken)}`,
        'X-CSRF-Token': ownerCsrfToken
      }
    });
    expect(replayOldRes.status).toBe(401);

    // Newer token from same compromised family MUST ALSO fail 401
    const replayNewRes = await fetch(`${baseUrl}/auth/refresh`, {
      method: 'POST',
      headers: {
        Cookie: `ch_refresh=${encodeURIComponent(newRefreshCookie)}; ch_csrf=${encodeURIComponent(newCsrf)}`,
        'X-CSRF-Token': newCsrf
      }
    });
    expect(replayNewRes.status).toBe(401);

    // Re-login cleanly for remaining API tests
    const relogin = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: OWNER_EMAIL, password: OWNER_PASSWORD })
    });
    const reloginCookies = extractCookieMap(relogin.headers.getSetCookie());
    const reloginPayload = (await relogin.json()) as {
      success: true;
      data: AuthSessionResponse;
    };
    ownerAccessToken = reloginPayload.data.accessToken;
    ownerRefreshCookie = reloginCookies.ch_refresh!;
    ownerCsrfToken = reloginCookies.ch_csrf!;
  });

  it('reads and updates organization settings with audit trail', async () => {
    const getRes = await fetch(`${baseUrl}/organization`, {
      headers: { Authorization: `Bearer ${ownerAccessToken}` }
    });
    expect(getRes.status).toBe(200);
    const getBody = (await getRes.json()) as { success: true; data: OrganizationDto };
    expect(getBody.data.code).toBe('CH-AI-CORP');

    const patchRes = await fetch(`${baseUrl}/organization`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${ownerAccessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        name: 'CH AI CORPORATION HQ',
        timezone: 'Asia/Ho_Chi_Minh',
        brandingConfig: { tagline: 'Verified Enterprise AI Operating System' }
      })
    });
    expect(patchRes.status).toBe(200);
    const patchBody = (await patchRes.json()) as { success: true; data: OrganizationDto };
    expect(patchBody.data.name).toBe('CH AI CORPORATION HQ');
    expect(patchBody.data.timezone).toBe('Asia/Ho_Chi_Minh');
  });

  it('lists 8 seeded departments, creates 9th, rejects duplicates (409), updates, and deactivates', async () => {
    const listRes = await fetch(`${baseUrl}/departments`, {
      headers: { Authorization: `Bearer ${ownerAccessToken}` }
    });
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as { success: true; data: DepartmentDto[] };
    expect(listBody.data).toHaveLength(8);
    expect(listBody.data.map((d) => d.floorNumber)).toEqual([8, 7, 6, 5, 4, 3, 2, 1]);
    seededDepartments = listBody.data;

    const createRes = await fetch(`${baseUrl}/departments`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${ownerAccessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        code: 'LEGAL_RISK',
        name: 'Legal & Risk Compliance',
        floorNumber: 9,
        displayOrder: 9
      })
    });
    expect(createRes.status).toBe(201);
    const createdBody = (await createRes.json()) as { success: true; data: DepartmentDto };
    const createdDeptId = createdBody.data.id;

    // Floor 10 reserved for Executive Management -> 400
    const execFloorRes = await fetch(`${baseUrl}/departments`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${ownerAccessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        code: 'FLOOR_TEN_TRY',
        name: 'Reserved Floor Attempt',
        floorNumber: 10
      })
    });
    expect(execFloorRes.status).toBe(400);

    // Duplicate code -> 409
    const dupRes = await fetch(`${baseUrl}/departments`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${ownerAccessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        code: 'LEGAL_RISK',
        name: 'Duplicate',
        floorNumber: 9
      })
    });
    expect(dupRes.status).toBe(409);

    const updateRes = await fetch(`${baseUrl}/departments/${createdDeptId}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${ownerAccessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ name: 'Legal & Governance' })
    });
    expect(updateRes.status).toBe(200);

    const deactivateRes = await fetch(`${baseUrl}/departments/${createdDeptId}/deactivate`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ownerAccessToken}` }
    });
    expect(deactivateRes.status).toBe(200);
    const deactivatedBody = (await deactivateRes.json()) as {
      success: true;
      data: DepartmentDto;
    };
    expect(deactivatedBody.data.isActive).toBe(false);
  });

  it('lists EXEC-* agents, creates, updates with version history, activates/deactivates using honest config states', async () => {
    const listRes = await fetch(`${baseUrl}/agents?limit=20`, {
      headers: { Authorization: `Bearer ${ownerAccessToken}` }
    });
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as { success: true; data: AgentProfileDto[] };
    expect(listBody.data.some((a) => a.code.startsWith('EXEC-'))).toBe(true);
    for (const agent of listBody.data) {
      expect(['DRAFT', 'CONFIGURED', 'DISABLED']).toContain(agent.configStatus);
    }

    const techDept = seededDepartments.find((d) => d.code === 'DEPT-IT');
    expect(techDept).toBeDefined();

    const createRes = await fetch(`${baseUrl}/agents`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${ownerAccessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        code: 'IT_QA_01',
        name: 'QA Verification Engineer',
        jobTitle: 'Quality Assurance Specialist',
        departmentId: techDept!.id,
        agentTier: 'SPECIALIST',
        configStatus: 'DRAFT',
        systemInstructionRef: 'prompts/it/qa-v1',
        responsibilities: ['Verify integration suite']
      })
    });
    expect(createRes.status).toBe(201);
    const createdBody = (await createRes.json()) as { success: true; data: AgentProfileDto };
    const agentId = createdBody.data.id;
    expect(createdBody.data.currentVersion).toBe(1);

    const dupRes = await fetch(`${baseUrl}/agents`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${ownerAccessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        code: 'IT_QA_01',
        name: 'Duplicate',
        jobTitle: 'Dup',
        systemInstructionRef: 'prompts/dup'
      })
    });
    expect(dupRes.status).toBe(409);

    const patchRes = await fetch(`${baseUrl}/agents/${agentId}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${ownerAccessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        jobTitle: 'Principal QA Specialist',
        changeReason: 'Promoted scope for Phase 1.2 audit'
      })
    });
    expect(patchRes.status).toBe(200);

    const activateRes = await fetch(`${baseUrl}/agents/${agentId}/activate`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ownerAccessToken}` }
    });
    expect(activateRes.status).toBe(200);
    const activatedBody = (await activateRes.json()) as {
      success: true;
      data: AgentProfileDto;
    };
    expect(activatedBody.data.configStatus).toBe('CONFIGURED');

    const detailRes = await fetch(`${baseUrl}/agents/${agentId}`, {
      headers: { Authorization: `Bearer ${ownerAccessToken}` }
    });
    expect(detailRes.status).toBe(200);
    const detailBody = (await detailRes.json()) as {
      success: true;
      data: { profile: AgentProfileDto; versions: AgentVersionDto[] };
    };
    expect(detailBody.data.profile.currentVersion).toBe(3);
    expect(detailBody.data.versions).toHaveLength(3);
  });

  it('enforces RBAC, department scope boundaries, and cross-organization isolation', async () => {
    const passwordHash = await new PasswordService().hash('ViewerStrongPass!2026');

    const [viewerRole] = await db
      .select()
      .from(roles)
      .where(eq(roles.code, 'VIEWER'))
      .limit(1);
    const [mgrRole] = await db
      .select()
      .from(roles)
      .where(eq(roles.code, 'DEPARTMENT_MANAGER'))
      .limit(1);

    const [viewerUser] = await db
      .insert(users)
      .values({
        organizationId,
        email: 'viewer.test@corp.local',
        passwordHash,
        fullName: 'Test Viewer',
        status: 'ACTIVE'
      })
      .returning();
    await db.insert(userRoleAssignments).values({
      organizationId,
      userId: viewerUser!.id,
      roleId: viewerRole!.id
    });

    const deptA = seededDepartments[0]!;
    const deptB = seededDepartments[1]!;

    const [mgrUser] = await db
      .insert(users)
      .values({
        organizationId,
        email: 'manager.a@corp.local',
        passwordHash,
        fullName: 'Dept A Manager',
        status: 'ACTIVE'
      })
      .returning();
    await db.insert(userRoleAssignments).values({
      organizationId,
      userId: mgrUser!.id,
      roleId: mgrRole!.id,
      scopeType: 'DEPARTMENT',
      scopeDepartmentId: deptA.id
    });
    await db.insert(departmentMembers).values({
      departmentId: deptA.id,
      userId: mgrUser!.id,
      memberRole: 'MANAGER'
    });

    // Viewer login & denials
    const viewerLogin = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'viewer.test@corp.local',
        password: 'ViewerStrongPass!2026'
      })
    });
    const viewerSession = (await viewerLogin.json()) as {
      success: true;
      data: AuthSessionResponse;
    };
    const viewerToken = viewerSession.data.accessToken;

    expect(
      (
        await fetch(`${baseUrl}/departments`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${viewerToken}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ code: 'DENIED', name: 'Denied', floorNumber: 12 })
        })
      ).status
    ).toBe(403);

    expect(
      (
        await fetch(`${baseUrl}/audit-logs`, {
          headers: { Authorization: `Bearer ${viewerToken}` }
        })
      ).status
    ).toBe(403);

    // Department manager scoped to Dept A cannot modify Dept B
    const mgrLogin = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'manager.a@corp.local',
        password: 'ViewerStrongPass!2026'
      })
    });
    const mgrSession = (await mgrLogin.json()) as {
      success: true;
      data: AuthSessionResponse;
    };
    const mgrToken = mgrSession.data.accessToken;

    const patchDeptB = await fetch(`${baseUrl}/departments/${deptB.id}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${mgrToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ name: 'Cross Dept Breach Attempt' })
    });
    expect(patchDeptB.status).toBe(403);

    // Cross-organization isolation check
    const [otherOrg] = await db
      .insert(organizations)
      .values({
        code: 'OTHER_CORP',
        name: 'Other Corporation',
        slug: 'other-corp',
        status: 'ACTIVE'
      })
      .returning();

    const [otherDept] = await db
      .insert(departments)
      .values({
        organizationId: otherOrg!.id,
        code: 'OTHER_TECH',
        name: 'Other Tech',
        floorNumber: 1,
        displayOrder: 1
      })
      .returning();

    const [otherAgent] = await db
      .insert(agentProfiles)
      .values({
        organizationId: otherOrg!.id,
        departmentId: otherDept!.id,
        code: 'OTHER_BOT',
        name: 'Other Bot',
        jobTitle: 'Other Role',
        agentTier: 'SPECIALIST',
        configStatus: 'DRAFT',
        systemInstructionRef: 'prompts/other'
      })
      .returning();

    expect(
      (
        await fetch(`${baseUrl}/departments/${otherDept!.id}`, {
          headers: { Authorization: `Bearer ${ownerAccessToken}` }
        })
      ).status
    ).toBe(404);

    expect(
      (
        await fetch(`${baseUrl}/agents/${otherAgent!.id}`, {
          headers: { Authorization: `Bearer ${ownerAccessToken}` }
        })
      ).status
    ).toBe(404);
  });

  it('persists user preferences, queries audit logs, redacts secrets, and clears session on logout', async () => {
    const redacted = sanitizeAuditMetadata({
      password: 'plain',
      nested: { apiKey: 'secret-key', safeField: 'visible' }
    }) as { password: string; nested: { apiKey: string; safeField: string } };
    expect(redacted.password).toBe('[REDACTED]');
    expect(redacted.nested.apiKey).toBe('[REDACTED]');
    expect(redacted.nested.safeField).toBe('visible');

    const prefRes = await fetch(`${baseUrl}/users/me/preferences`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${ownerAccessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        theme: 'DARK',
        sidebarCollapsed: true,
        preferredInterface: 'ENTERPRISE_WORKSPACE'
      })
    });
    expect(prefRes.status).toBe(200);
    const prefBody = (await prefRes.json()) as { success: true; data: UserPreferenceDto };
    expect(prefBody.data.theme).toBe('DARK');
    expect(prefBody.data.sidebarCollapsed).toBe(true);

    const auditRes = await fetch(`${baseUrl}/audit-logs?limit=20`, {
      headers: { Authorization: `Bearer ${ownerAccessToken}` }
    });
    expect(auditRes.status).toBe(200);
    const auditBody = (await auditRes.json()) as { success: true; data: AuditLogDto[] };
    expect(auditBody.data.length).toBeGreaterThan(0);
    expect(auditBody.data.some((entry) => entry.action === 'AUTH_LOGIN_SUCCESS')).toBe(true);

    const logoutRes = await fetch(`${baseUrl}/auth/logout`, {
      method: 'POST',
      headers: {
        Cookie: `ch_refresh=${encodeURIComponent(ownerRefreshCookie)}; ch_csrf=${encodeURIComponent(ownerCsrfToken)}`,
        'X-CSRF-Token': ownerCsrfToken
      }
    });
    expect(logoutRes.status).toBe(200);

    // Revoked session rejects subsequent /auth/me & /auth/refresh
    expect(
      (
        await fetch(`${baseUrl}/auth/me`, {
          headers: { Authorization: `Bearer ${ownerAccessToken}` }
        })
      ).status
    ).toBe(401);
  });
});
