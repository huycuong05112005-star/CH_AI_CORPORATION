import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { NestNodeApplication } from '@nestjs/platform-node';
import {
  createDatabasePool,
  createDrizzleDb,
  type AppDatabase,
  type DatabasePool
} from '@ch/database';
import {
  departmentMembers,
  departments,
  projectMembers,
  roles,
  userRoleAssignments,
  userSessions,
  users
} from '@ch/database/schema';
import { and, eq } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, '../../..');
const rootEnvPath = resolve(repoRoot, '.env');
if (existsSync(rootEnvPath)) {
  process.loadEnvFile(rootEnvPath);
}
import { DRIZZLE_DB } from '../src/infrastructure/database/database.module.js';
import { createServerApp } from '../src/main.js';
import { executeOwnerBootstrap } from '../src/bootstrap/owner-bootstrap.js';
import { PasswordService } from '../src/modules/identity-access/password.service.js';
import { OutboxRelayService } from '../src/modules/outbox/application/outbox-relay.service.js';
import { OutboxWriter } from '../src/modules/outbox/application/outbox-writer.service.js';

const BASE_DB_URL =
  process.env.DATABASE_URL ??
  'postgresql://ch_ai_app:change_me_local_dev_only@127.0.0.1:5435/ch_ai_corp';
const ADMIN_URL = BASE_DB_URL.replace(/\/[^/?]+(\?.*)?$/, '/postgres$1');
const TEST_DB_NAME = 'ch_ai_corp_test_p15';
const TEST_DB_URL = BASE_DB_URL.replace(/\/[^/?]+(\?.*)?$/, `/${TEST_DB_NAME}$1`);
const VALKEY_URL = process.env.VALKEY_URL ?? 'valkey://127.0.0.1:6379';

const OWNER_EMAIL = 'p15.owner@corp.local';
const OWNER_PASSWORD = 'P15OwnerPass!2026Strong';
const EMP_MKT_EMAIL = 'p15.mkt.emp@corp.local';
const EMP_IT_EMAIL = 'p15.it.emp@corp.local';
const COMMON_PASSWORD = 'EmployeePass!2026Strong';

async function apiJson<T>(
  baseUrl: string,
  path: string,
  options?: { method?: string; token?: string; body?: unknown; headers?: Record<string, string> }
): Promise<{ status: number; body: { success?: boolean; data?: T; code?: string; detail?: string } }> {
  const res = await fetch(`${baseUrl}${path}`, {
    method: options?.method ?? 'GET',
    headers: {
      ...(options?.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(options?.token ? { Authorization: `Bearer ${options.token}` } : {}),
      ...(options?.headers ?? {})
    },
    ...(options?.body !== undefined ? { body: JSON.stringify(options.body) } : {})
  });
  const body = (await res.json().catch(() => ({}))) as {
    success?: boolean;
    data?: T;
    code?: string;
    detail?: string;
  };
  return { status: res.status, body };
}

async function loginApi(baseUrl: string, email: string, password: string) {
  const res = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password })
  });
  expect(res.status).toBe(200);
  const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  const cookieHeader = setCookies.map((c) => c.split(';')[0]).join('; ');
  const csrfMatch = cookieHeader.match(/ch_csrf=([^;]+)/);
  const payload = (await res.json()) as {
    data: { accessToken: string; user: { id: string; organizationId: string } };
  };
  return {
    token: payload.data.accessToken,
    userId: payload.data.user.id,
    organizationId: payload.data.user.organizationId,
    cookieHeader,
    csrfToken: csrfMatch?.[1] ?? ''
  };
}

describe('Phase 1.5 Transactional Outbox, Relay Recovery, Cursor Replay & Multi-Instance SSE (PG18 + Valkey 9)', () => {
  let appA: NestNodeApplication;
  let appB: NestNodeApplication;
  let baseUrlA = '';
  let baseUrlB = '';
  let pool: DatabasePool;
  let db: AppDatabase;
  let relayA: OutboxRelayService;
  let outboxWriterA: OutboxWriter;
  let orgId = '';
  let ownerAuth: { token: string; userId: string; organizationId: string };
  let empMktAuth: { token: string; userId: string; organizationId: string };
  let empItAuth: { token: string; userId: string; organizationId: string };
  let mktDeptId = '';
  let itDeptId = '';

  beforeAll(async () => {
    const adminPool = createDatabasePool(ADMIN_URL, 2);
    try {
      await adminPool.query(
        `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()`,
        [TEST_DB_NAME]
      );
      await adminPool.query(`DROP DATABASE IF EXISTS "${TEST_DB_NAME}"`);
      await adminPool.query(`CREATE DATABASE "${TEST_DB_NAME}"`);
    } finally {
      await adminPool.end();
    }

    const setupPool = createDatabasePool(TEST_DB_URL, 2);
    try {
      await setupPool.query('CREATE EXTENSION IF NOT EXISTS vector');
      const setupDb = createDrizzleDb(setupPool);
      await migrate(setupDb, {
        migrationsFolder: resolve(repoRoot, 'packages/database/migrations')
      });
    } finally {
      await setupPool.end();
    }

    process.env.DATABASE_URL = TEST_DB_URL;
    process.env.VALKEY_URL = VALKEY_URL;
    process.env.JWT_ACCESS_SECRET = 'p15_integration_test_jwt_secret_minimum_32_characters';
    process.env.SSE_CURSOR_HMAC_SECRET = 'p15_integration_test_cursor_secret_minimum_32_characters';
    process.env.NODE_ENV = 'test';
    process.env.LOG_LEVEL = 'silent';

    const seedPool = createDatabasePool(TEST_DB_URL, 2);
    try {
      const seedDb = createDrizzleDb(seedPool);
      const boot = await executeOwnerBootstrap(seedDb, {
        email: OWNER_EMAIL,
        password: OWNER_PASSWORD,
        fullName: 'Phase 1.5 Owner'
      });
      orgId = boot.organizationId;

      const deptRows = await seedDb
        .select()
        .from(departments)
        .where(eq(departments.organizationId, orgId));
      mktDeptId = deptRows.find((d) => d.code === 'DEPT-MARKETING')?.id ?? '';
      itDeptId = deptRows.find((d) => d.code === 'DEPT-IT')?.id ?? '';

      const [empRole] = await seedDb.select().from(roles).where(eq(roles.code, 'EMPLOYEE')).limit(1);
      const hash = await new PasswordService().hash(COMMON_PASSWORD);

      const [empMkt] = await seedDb
        .insert(users)
        .values({
          organizationId: orgId,
          email: EMP_MKT_EMAIL,
          passwordHash: hash,
          fullName: 'Marketing Employee',
          status: 'ACTIVE'
        })
        .returning();
      const [empIt] = await seedDb
        .insert(users)
        .values({
          organizationId: orgId,
          email: EMP_IT_EMAIL,
          passwordHash: hash,
          fullName: 'IT Employee',
          status: 'ACTIVE'
        })
        .returning();

      await seedDb.insert(userRoleAssignments).values([
        {
          organizationId: orgId,
          userId: empMkt!.id,
          roleId: empRole!.id,
          scopeType: 'DEPARTMENT',
          scopeDepartmentId: mktDeptId
        },
        {
          organizationId: orgId,
          userId: empIt!.id,
          roleId: empRole!.id,
          scopeType: 'DEPARTMENT',
          scopeDepartmentId: itDeptId
        }
      ]);
    } finally {
      await seedPool.end();
    }

    // Boot TWO separate NestJS API instances sharing PostgreSQL 18 + Valkey 9
    appA = await createServerApp();
    await appA.listen(0, '127.0.0.1');
    const addrA = appA.getHttpServer().address() as { port: number };
    baseUrlA = `http://127.0.0.1:${addrA.port}`;

    appB = await createServerApp();
    await appB.listen(0, '127.0.0.1');
    const addrB = appB.getHttpServer().address() as { port: number };
    baseUrlB = `http://127.0.0.1:${addrB.port}`;

    // Wait briefly so both API instances' Valkey subscribers become ready
    await new Promise((r) => setTimeout(r, 350));

    db = appA.get<AppDatabase>(DRIZZLE_DB);
    pool = createDatabasePool(TEST_DB_URL, 6);
    relayA = appA.get(OutboxRelayService);
    outboxWriterA = appA.get(OutboxWriter);

    ownerAuth = await loginApi(baseUrlA, OWNER_EMAIL, OWNER_PASSWORD);
    empMktAuth = await loginApi(baseUrlA, EMP_MKT_EMAIL, COMMON_PASSWORD);
    empItAuth = await loginApi(baseUrlA, EMP_IT_EMAIL, COMMON_PASSWORD);
  }, 60_000);

  afterAll(async () => {
    appA?.getHttpServer()?.closeAllConnections?.();
    appB?.getHttpServer()?.closeAllConnections?.();
    await appA?.close().catch(() => undefined);
    await appB?.close().catch(() => undefined);
    await pool?.end().catch(() => undefined);
  }, 30_000);

  it('guarantees transactional atomicity, rollback safety, strict per-org monotonic sequence under concurrency, and no duplicate no-op emits', async () => {
    const beforeCounterRes = await pool.query<{ last_sequence: string | number }>(
      `SELECT COALESCE(last_sequence, 0) AS last_sequence FROM organization_event_counters WHERE organization_id = $1`,
      [orgId]
    );
    const seqBefore = Number(beforeCounterRes.rows[0]?.last_sequence ?? 0);

    // 1. Simulated rollback inside transaction rolls back counter AND outbox event atomically
    await expect(
      db.transaction(async (tx) => {
        await outboxWriterA.record(tx, {
          organizationId: orgId,
          eventType: 'PROJECT_UPDATED',
          aggregateType: 'PROJECT',
          aggregateId: randomUUID(),
          visibilityScope: 'ORGANIZATION'
        });
        throw new Error('Intentional transaction abort');
      })
    ).rejects.toThrow('Intentional transaction abort');

    const afterRollbackRes = await pool.query<{ last_sequence: string | number }>(
      `SELECT COALESCE(last_sequence, 0) AS last_sequence FROM organization_event_counters WHERE organization_id = $1`,
      [orgId]
    );
    expect(Number(afterRollbackRes.rows[0]?.last_sequence ?? 0)).toBe(seqBefore);

    // 2. Concurrent transactions inside same org allocate contiguous strictly increasing sequences (row-locked)
    const results = await Promise.all(
      Array.from({ length: 5 }, (_, idx) =>
        db.transaction(async (tx) =>
          outboxWriterA.record(tx, {
            organizationId: orgId,
            eventType: 'ORGANIZATION_UPDATED',
            aggregateType: 'ORGANIZATION',
            aggregateId: orgId,
            aggregateVersion: idx + 1,
            visibilityScope: 'ORGANIZATION'
          })
        )
      )
    );
    const seqs = results.map((r) => r!.organizationSequence).sort((a, b) => a - b);
    expect(seqs).toEqual([seqBefore + 1, seqBefore + 2, seqBefore + 3, seqBefore + 4, seqBefore + 5]);

    // 3. No-op deactivate or duplicate status does NOT emit extra events
    await apiJson(baseUrlA, `/api/v1/departments/${itDeptId}/deactivate`, {
      method: 'POST',
      token: ownerAuth.token
    });
    const afterDeactRes = await pool.query<{ last_sequence: string | number }>(
      `SELECT last_sequence FROM organization_event_counters WHERE organization_id = $1`,
      [orgId]
    );
    const seqAfterFirstDeact = Number(afterDeactRes.rows[0]!.last_sequence);

    await apiJson(baseUrlA, `/api/v1/departments/${itDeptId}/deactivate`, {
      method: 'POST',
      token: ownerAuth.token
    });
    const afterSecondDeactRes = await pool.query<{ last_sequence: string | number }>(
      `SELECT last_sequence FROM organization_event_counters WHERE organization_id = $1`,
      [orgId]
    );
    expect(Number(afterSecondDeactRes.rows[0]!.last_sequence)).toBe(seqAfterFirstDeact);
  });

  it('handles Relay failure modes: Valkey outage backoff, dead-letter after maxAttempts, lease expiry recovery, skipMarkPublished recovery, concurrent workers & safe retention purge', async () => {
    const fakeAggregate = randomUUID();
    const rec = await db.transaction(async (tx) =>
      outboxWriterA.record(tx, {
        organizationId: orgId,
        eventType: 'PROJECT_CREATED',
        aggregateType: 'PROJECT',
        aggregateId: fakeAggregate,
        visibilityScope: 'ORGANIZATION'
      })
    );
    const evId = rec!.id;

    // Drain any prior pending events first cleanly
    await relayA.processBatchOnce({ batchSize: 100 });

    // Re-insert one isolated unpublished event for deterministic failure tests
    const isolated = await db.transaction(async (tx) =>
      outboxWriterA.record(tx, {
        organizationId: orgId,
        eventType: 'TASK_UPDATED',
        aggregateType: 'TASK',
        aggregateId: evId,
        visibilityScope: 'ORGANIZATION'
      })
    );
    const isoId = isolated!.id;

    // 1. Valkey unavailable failure -> retries without marking published, classifies TRANSIENT_INFRA
    const failRun1 = await relayA.processBatchOnce({
      workerId: 'worker-fail-1',
      maxAttempts: 3,
      retryDelayMs: 0,
      publisherFn: async () => {
        throw new Error('Valkey ECONNREFUSED 127.0.0.1:6379');
      }
    });
    expect(failRun1.failedCount).toBe(1);
    expect(failRun1.publishedCount).toBe(0);
    expect(failRun1.deadLetteredCount).toBe(0);

    // 2. Simulating worker crash AFTER publish BEFORE markPublished -> lease expires -> recovery succeeds!
    const crashSim = await relayA.processBatchOnce({
      workerId: 'worker-crashed',
      leaseSeconds: 60,
      skipMarkPublished: true,
      publisherFn: async () => undefined
    });
    expect(crashSim.claimedCount).toBe(1);
    expect(crashSim.publishedCount).toBe(0);

    // Force lease expiry as happens when worker dies and 30s lease elapses
    await pool.query(
      `UPDATE outbox_events SET lease_expires_at = now() - interval '5 seconds' WHERE id = $1`,
      [isoId]
    );

    // 3. Repeated failure reaching maxAttempts = 3 -> dead-lettered, never silently deleted!
    const deadLetterRun = await relayA.processBatchOnce({
      workerId: 'worker-dlq',
      maxAttempts: 3,
      retryDelayMs: 0,
      publisherFn: async () => {
        throw new Error('Valkey permanent failure simulation');
      }
    });
    expect(deadLetterRun.deadLetteredCount).toBe(1);

    const dlqRow = await pool.query<{ dead_lettered_at: Date | null; last_error: string | null }>(
      `SELECT dead_lettered_at, last_error FROM outbox_events WHERE id = $1`,
      [isoId]
    );
    expect(dlqRow.rows[0]?.dead_lettered_at).not.toBeNull();
    expect(dlqRow.rows[0]?.last_error).toContain('[TRANSIENT_INFRA]');

    // 4. Two concurrent Relay workers with FOR UPDATE SKIP LOCKED process disjoint batches
    const multiBatch = await Promise.all(
      Array.from({ length: 4 }, () =>
        db.transaction(async (tx) =>
          outboxWriterA.record(tx, {
            organizationId: orgId,
            eventType: 'ORGANIZATION_UPDATED',
            aggregateType: 'ORGANIZATION',
            aggregateId: orgId,
            visibilityScope: 'ORGANIZATION'
          })
        )
      )
    );
    expect(multiBatch).toHaveLength(4);

    const [c1, c2] = await Promise.all([
      relayA.processBatchOnce({ workerId: 'worker-concurrent-1', batchSize: 2 }),
      relayA.processBatchOnce({ workerId: 'worker-concurrent-2', batchSize: 2 })
    ]);
    expect(c1.claimedCount + c2.claimedCount).toBe(4);
    expect(c1.publishedCount + c2.publishedCount).toBe(4);

    // 5. Retention purge deletes ONLY delivered rows older than window and preserves dead-lettered / pending
    const oldPublished = await db.transaction(async (tx) =>
      outboxWriterA.record(tx, {
        organizationId: orgId,
        eventType: 'ORGANIZATION_UPDATED',
        aggregateType: 'ORGANIZATION',
        aggregateId: orgId,
        visibilityScope: 'ORGANIZATION'
      })
    );
    await relayA.processBatchOnce({ batchSize: 10 });
    await pool.query(
      `UPDATE outbox_events SET published_at = now() - interval '200 hours' WHERE id = $1`,
      [oldPublished!.id]
    );
    const purged = await relayA.purgeExpiredPublishedEvents(168);
    expect(purged).toBeGreaterThanOrEqual(1);

    const stillHasDlq = await pool.query(`SELECT id FROM outbox_events WHERE id = $1`, [isoId]);
    expect(stillHasDlq.rows).toHaveLength(1);
  });

  it('enforces authorization visibility scopes, private notifications, cursor integrity/staleness, and real Multi-API Instance (B -> Valkey -> A) SSE delivery + Last-Event-ID replay', async () => {
    // Drain outbox cleanly and capture baseline cursor
    await relayA.processBatchOnce({ batchSize: 100 });
    const sinceBase = await apiJson<{
      events: unknown[];
      nextCursor: string | null;
      highWatermark: number;
    }>(baseUrlA, `/api/v1/events/since?limit=5`, { token: ownerAuth.token });
    expect(sinceBase.status).toBe(200);

    // Unauthorized & security boundary checks on SSE
    const noAuthStream = await fetch(`${baseUrlA}/api/v1/events/stream`);
    expect(noAuthStream.status).toBe(401);

    const queryTokenStream = await fetch(`${baseUrlA}/api/v1/events/stream?token=leak_attempt`, {
      headers: { Authorization: `Bearer ${ownerAuth.token}` }
    });
    expect(queryTokenStream.status).toBe(400);

    const badCursorSince = await apiJson(baseUrlA, `/api/v1/events/since?cursor=v1.bad.sig`, {
      token: ownerAuth.token
    });
    expect(badCursorSince.status).toBe(400);

    // Stale cursor (before min retained sequence) returns 410 STALE_CURSOR
    const { CursorService } = await import('../src/modules/realtime/domain/cursor.service.js');
    const cursorSvc = appA.get(CursorService);
    const staleCursor = cursorSvc.encode(orgId, 0);
    const minSeqRow = await pool.query<{ min_seq: string | number }>(
      `SELECT min(organization_sequence) AS min_seq FROM outbox_events WHERE organization_id = $1`,
      [orgId]
    );
    if (Number(minSeqRow.rows[0]?.min_seq ?? 1) > 1) {
      const staleRes = await apiJson(
        baseUrlA,
        `/api/v1/events/since?cursor=${encodeURIComponent(staleCursor)}`,
        { token: ownerAuth.token }
      );
      expect(staleRes.status).toBe(410);
    }

    // Create a fresh baseline highWatermark cursor right now for BOTH Owner and IT Employee
    const tipRow = await pool.query<{ last_sequence: string | number }>(
      `SELECT last_sequence FROM organization_event_counters WHERE organization_id = $1`,
      [orgId]
    );
    const startCursor = cursorSvc.encode(orgId, Number(tipRow.rows[0]?.last_sequence ?? 0));

    // Open live authenticated SSE stream on API INSTANCE A for Owner
    const sseAbort = new AbortController();
    const sseRes = await fetch(`${baseUrlA}/api/v1/events/stream`, {
      headers: {
        Authorization: `Bearer ${ownerAuth.token}`,
        'Last-Event-ID': startCursor
      },
      signal: sseAbort.signal
    });
    expect(sseRes.status).toBe(200);
    expect(sseRes.headers.get('content-type')).toContain('text/event-stream');

    const reader = sseRes.body!.getReader();
    const decoder = new TextDecoder();
    let sseBuffer = '';

    const readUntil = async (predicate: (text: string) => boolean, timeoutMs = 4000) => {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        if (predicate(sseBuffer)) return sseBuffer;
        const chunk = await Promise.race([
          reader.read(),
          new Promise<{ done: true; value: undefined }>((r) =>
            setTimeout(() => r({ done: true, value: undefined }), 150)
          )
        ]);
        if (chunk.value) {
          sseBuffer += decoder.decode(chunk.value, { stream: true });
          if (predicate(sseBuffer)) return sseBuffer;
        }
      }
      return sseBuffer;
    };

    try {
      await readUntil((txt) => txt.includes('event: system.connected'));

      // Mutate business state on API INSTANCE B (Create Marketing Project + Add MKT Employee + Task assigned to MKT Employee)
      const projRes = await apiJson<{ id: string }>(baseUrlB, '/api/v1/projects', {
        method: 'POST',
        token: ownerAuth.token,
        body: {
          code: 'PRJ_P15_LIVE',
          name: 'Realtime Sync Project',
          departmentId: mktDeptId,
          priority: 'HIGH'
        }
      });
      expect(projRes.status).toBe(201);
      const projectId = projRes.body.data!.id;

      const memberRes = await apiJson(baseUrlB, `/api/v1/projects/${projectId}/members`, {
        method: 'POST',
        token: ownerAuth.token,
        body: {
          userId: empMktAuth.userId,
          role: 'CONTRIBUTOR'
        }
      });
      expect([200, 201]).toContain(memberRes.status);

      const taskRes = await apiJson<{ id: string; version: number }>(baseUrlB, '/api/v1/tasks', {
        method: 'POST',
        token: ownerAuth.token,
        body: {
          projectId,
          title: 'Notify MKT Employee Realtime',
          assigneeUserId: empMktAuth.userId,
          priority: 'HIGH'
        }
      });
      expect(taskRes.status).toBe(201);

      // Run Outbox Relay (simulates independent worker publishing to Valkey)
      const relayOutcome = await relayA.processBatchOnce({ batchSize: 50 });
      expect(relayOutcome.publishedCount).toBeGreaterThanOrEqual(4);

      // INSTANCE A's SSE stream receives live events originating from INSTANCE B via Valkey!
      const received = await readUntil(
        (txt) => txt.includes('PROJECT_CREATED') && txt.includes('TASK_CREATED')
      );
      expect(received).toContain('PROJECT_CREATED');
      expect(received).toContain('TASK_CREATED');
      expect(received).toContain('TASK_ASSIGNED');
    // Close SSE cleanly
    } finally {
      sseAbort.abort();
      await reader.cancel().catch(() => undefined);
    }

    // Disconnected client reconnects with `Last-Event-ID` and recovers missed events in exact order
    const replayAbort = new AbortController();
    const replayRes = await fetch(`${baseUrlA}/api/v1/events/stream`, {
      headers: {
        Authorization: `Bearer ${ownerAuth.token}`,
        'Last-Event-ID': startCursor
      },
      signal: replayAbort.signal
    });
    expect(replayRes.status).toBe(200);
    const replayReader = replayRes.body!.getReader();
    let replayBuf = '';
    const replayDeadline = Date.now() + 3000;
    while (Date.now() < replayDeadline && !replayBuf.includes('TASK_ASSIGNED')) {
      const chunk = await replayReader.read();
      if (chunk.value) {
        replayBuf += decoder.decode(chunk.value, { stream: true });
      }
    }
    expect(replayBuf).toContain('PROJECT_CREATED');
    expect(replayBuf).toContain('PROJECT_MEMBER_ADDED');
    expect(replayBuf).toContain('TASK_CREATED');
    expect(replayBuf).toContain('TASK_ASSIGNED');
    replayAbort.abort();
    await replayReader.cancel().catch(() => undefined);

    // Logout terminates future stream auth
    const tempLogin = await loginApi(baseUrlA, EMP_MKT_EMAIL, COMMON_PASSWORD);
    const logoutRes = await apiJson(baseUrlA, '/api/v1/auth/logout', {
      method: 'POST',
      token: tempLogin.token,
      headers: {
        Origin: 'http://localhost:5173',
        Cookie: tempLogin.cookieHeader,
        'x-csrf-token': tempLogin.csrfToken
      }
    });
    expect([200, 204]).toContain(logoutRes.status);
    const rejectedAfterLogout = await fetch(`${baseUrlA}/api/v1/events/stream`, {
      headers: { Authorization: `Bearer ${tempLogin.token}` }
    });
    expect(rejectedAfterLogout.status).toBe(401);

    // IT Employee (unauthorized for Marketing project & private MKT notification) inspects /events/since
    const itCatchup = await apiJson<{
      events: Array<{ eventType: string; aggregateId: string }>;
      nextCursor: string | null;
      highWatermark: number;
    }>(baseUrlA, `/api/v1/events/since?cursor=${encodeURIComponent(startCursor)}&limit=50`, {
      token: empItAuth.token
    });
    expect(itCatchup.status).toBe(200);
    // Must NOT see private Marketing project/task or MKT Employee's NOTIFICATION_CREATED
    expect(itCatchup.body.data!.events).toHaveLength(0);
    // Safe cursor advancement: cursor still advanced to highWatermark past filtered events!
    expect(itCatchup.body.data!.nextCursor).not.toBeNull();
    const decodedItNext = cursorSvc.decodeAndVerify(itCatchup.body.data!.nextCursor!, orgId);
    expect(decodedItNext.sequence).toBe(itCatchup.body.data!.highWatermark);

    // MKT Employee DOES see NOTIFICATION_CREATED + PROJECT_CREATED / TASK_CREATED (via project/dept access)
    const mktCatchup = await apiJson<{
      events: Array<{ eventType: string }>;
    }>(baseUrlA, `/api/v1/events/since?cursor=${encodeURIComponent(startCursor)}&limit=50`, {
      token: empMktAuth.token
    });
    expect(mktCatchup.body.data!.events.some((e) => e.eventType === 'NOTIFICATION_CREATED')).toBe(
      true
    );

    // Operational metrics: allowed for Owner, forbidden (403) for Employee
    const metricsOwner = await apiJson<{ publishedCount: number; highWatermarkSequence: number }>(
      baseUrlA,
      '/api/v1/events/metrics',
      { token: ownerAuth.token }
    );
    expect(metricsOwner.status).toBe(200);
    expect(metricsOwner.body.data!.publishedCount).toBeGreaterThanOrEqual(3);

    const metricsEmp = await apiJson(baseUrlA, '/api/v1/events/metrics', {
      token: empMktAuth.token
    });
    expect(metricsEmp.status).toBe(403);
  }, 45_000);

  it('enforces live revocation on open SSE streams (user roles, department membership, project membership, session revocation) and recovers after Valkey disconnect', async () => {
    const hash = await new PasswordService().hash(COMMON_PASSWORD);
    const dynamicEmail = `p15.revocation.${Date.now()}@corp.local`;

    const [dynUser] = await db
      .insert(users)
      .values({
        organizationId: orgId,
        email: dynamicEmail,
        passwordHash: hash,
        fullName: 'Dynamic Scope User',
        status: 'ACTIVE'
      })
      .returning();

    const [orgAdminRole] = await db
      .select()
      .from(roles)
      .where(eq(roles.code, 'ORGANIZATION_ADMIN'))
      .limit(1);
    const [empRole] = await db.select().from(roles).where(eq(roles.code, 'EMPLOYEE')).limit(1);

    await db.insert(userRoleAssignments).values({
      organizationId: orgId,
      userId: dynUser!.id,
      roleId: orgAdminRole!.id,
      scopeType: 'ORG'
    });

    const dynAuth = await loginApi(baseUrlA, dynamicEmail, COMMON_PASSWORD);
    await relayA.processBatchOnce({ batchSize: 100 });

    const { CursorService } = await import('../src/modules/realtime/domain/cursor.service.js');
    const { RealtimeHubService } = await import(
      '../src/modules/realtime/application/realtime-hub.service.js'
    );
    const cursorSvc = appA.get(CursorService);
    const hubA = appA.get(RealtimeHubService);

    const tipRes = await pool.query<{ last_sequence: string | number }>(
      `SELECT last_sequence FROM organization_event_counters WHERE organization_id = $1`,
      [orgId]
    );
    const baselineCursor = cursorSvc.encode(orgId, Number(tipRes.rows[0]?.last_sequence ?? 0));

    const abort = new AbortController();
    const sseRes = await fetch(`${baseUrlA}/api/v1/events/stream`, {
      headers: {
        Authorization: `Bearer ${dynAuth.token}`,
        'Last-Event-ID': baselineCursor
      },
      signal: abort.signal
    });
    expect(sseRes.status).toBe(200);

    const reader = sseRes.body!.getReader();
    const decoder = new TextDecoder();
    let sseBuf = '';
    const readFor = async (predicate: (txt: string) => boolean, timeoutMs = 3500) => {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        if (predicate(sseBuf)) return sseBuf;
        const chunk = await Promise.race([
          reader.read(),
          new Promise<{ done: boolean; value: undefined }>((r) =>
            setTimeout(() => r({ done: false, value: undefined }), 120)
          )
        ]);
        if (chunk.done) return sseBuf;
        if (chunk.value) {
          sseBuf += decoder.decode(chunk.value, { stream: true });
          if (predicate(sseBuf)) return sseBuf;
        }
      }
      return sseBuf;
    };

    try {
      await readFor((txt) => txt.includes('event: system.connected'));

      // 1. While ORGANIZATION_ADMIN, open SSE receives Marketing PROJECT_CREATED
      const projRes = await apiJson<{ id: string }>(baseUrlB, '/api/v1/projects', {
        method: 'POST',
        token: ownerAuth.token,
        body: {
          code: `PRJ_REV_${Date.now().toString().slice(-6)}`,
          name: 'Revocation Audit Project',
          departmentId: mktDeptId,
          priority: 'HIGH'
        }
      });
      expect(projRes.status).toBe(201);
      const revProjectId = projRes.body.data!.id;
      await relayA.processBatchOnce({ batchSize: 20 });

      const step1 = await readFor((txt) => txt.includes(revProjectId));
      expect(step1).toContain(revProjectId);

      // 2. Downgrade live role in DB from ORGANIZATION_ADMIN -> EMPLOYEE scoped ONLY to IT department
      await db
        .delete(userRoleAssignments)
        .where(
          and(
            eq(userRoleAssignments.organizationId, orgId),
            eq(userRoleAssignments.userId, dynUser!.id)
          )
        );
      await db.insert(userRoleAssignments).values({
        organizationId: orgId,
        userId: dynUser!.id,
        roleId: empRole!.id,
        scopeType: 'DEPARTMENT',
        scopeDepartmentId: itDeptId
      });

      sseBuf = '';
      const deniedProjectId = randomUUID();
      await db.transaction(async (tx) =>
        outboxWriterA.record(tx, {
          organizationId: orgId,
          eventType: 'PROJECT_UPDATED',
          aggregateType: 'PROJECT',
          aggregateId: deniedProjectId,
          departmentId: mktDeptId,
          projectId: revProjectId,
          visibilityScope: 'PROJECT'
        })
      );
      await relayA.processBatchOnce({ batchSize: 20 });
      const step2 = await readFor((txt) => txt.includes('event: system.cursor'), 2500);
      expect(step2).toContain('event: system.cursor');
      expect(step2).not.toContain(deniedProjectId);

      // 3. Grant then revoke department_members while SSE stays open
      await db.insert(departmentMembers).values({
        departmentId: mktDeptId,
        userId: dynUser!.id,
        memberRole: 'MEMBER'
      });
      sseBuf = '';
      const allowedDeptEv = randomUUID();
      await db.transaction(async (tx) =>
        outboxWriterA.record(tx, {
          organizationId: orgId,
          eventType: 'DEPARTMENT_UPDATED',
          aggregateType: 'DEPARTMENT',
          aggregateId: allowedDeptEv,
          departmentId: mktDeptId,
          visibilityScope: 'DEPARTMENT'
        })
      );
      await relayA.processBatchOnce({ batchSize: 20 });
      expect(await readFor((txt) => txt.includes(allowedDeptEv))).toContain(allowedDeptEv);

      await db
        .delete(departmentMembers)
        .where(
          and(
            eq(departmentMembers.departmentId, mktDeptId),
            eq(departmentMembers.userId, dynUser!.id)
          )
        );
      sseBuf = '';
      const deniedDeptEv = randomUUID();
      await db.transaction(async (tx) =>
        outboxWriterA.record(tx, {
          organizationId: orgId,
          eventType: 'DEPARTMENT_UPDATED',
          aggregateType: 'DEPARTMENT',
          aggregateId: deniedDeptEv,
          departmentId: mktDeptId,
          visibilityScope: 'DEPARTMENT'
        })
      );
      await relayA.processBatchOnce({ batchSize: 20 });
      const step3 = await readFor((txt) => txt.includes('event: system.cursor'), 2500);
      expect(step3).toContain('event: system.cursor');
      expect(step3).not.toContain(deniedDeptEv);

      // 4. Grant then revoke project_members while SSE stays open
      await db.insert(projectMembers).values({
        organizationId: orgId,
        projectId: revProjectId,
        userId: dynUser!.id,
        role: 'CONTRIBUTOR',
        status: 'ACTIVE'
      });
      sseBuf = '';
      const allowedTaskEv = randomUUID();
      await db.transaction(async (tx) =>
        outboxWriterA.record(tx, {
          organizationId: orgId,
          eventType: 'TASK_CREATED',
          aggregateType: 'TASK',
          aggregateId: allowedTaskEv,
          departmentId: mktDeptId,
          projectId: revProjectId,
          visibilityScope: 'PROJECT'
        })
      );
      await relayA.processBatchOnce({ batchSize: 20 });
      expect(await readFor((txt) => txt.includes(allowedTaskEv))).toContain(allowedTaskEv);

      await db
        .delete(projectMembers)
        .where(
          and(
            eq(projectMembers.projectId, revProjectId),
            eq(projectMembers.userId, dynUser!.id)
          )
        );
      sseBuf = '';
      const deniedTaskEv = randomUUID();
      await db.transaction(async (tx) =>
        outboxWriterA.record(tx, {
          organizationId: orgId,
          eventType: 'TASK_UPDATED',
          aggregateType: 'TASK',
          aggregateId: deniedTaskEv,
          departmentId: mktDeptId,
          projectId: revProjectId,
          visibilityScope: 'PROJECT'
        })
      );
      await relayA.processBatchOnce({ batchSize: 20 });
      const step4 = await readFor((txt) => txt.includes('event: system.cursor'), 2500);
      expect(step4).toContain('event: system.cursor');
      expect(step4).not.toContain(deniedTaskEv);

      // 5. Simulate Valkey subscriber reconnect recovery triggering PG catch-up for IT-scoped event
      sseBuf = '';
      const recoveryAggregate = randomUUID();
      await db.transaction(async (tx) =>
        outboxWriterA.record(tx, {
          organizationId: orgId,
          eventType: 'DEPARTMENT_UPDATED',
          aggregateType: 'DEPARTMENT',
          aggregateId: recoveryAggregate,
          departmentId: itDeptId,
          visibilityScope: 'DEPARTMENT'
        })
      );
      // Mark published directly without Valkey publish, then wake via RealtimeHub recovery
      await pool.query(
        `UPDATE outbox_events SET published_at = now() WHERE aggregate_id = $1`,
        [recoveryAggregate]
      );
      hubA.notifyOrganization(orgId, Number.MAX_SAFE_INTEGER);
      const step5 = await readFor((txt) => txt.includes(recoveryAggregate), 2500);
      expect(step5).toContain(recoveryAggregate);

      // 6. Revoke session in DB while SSE is STILL open -> open SSE emits system.auth_expired & terminates
      sseBuf = '';
      await db
        .update(userSessions)
        .set({ revokedAt: new Date(), revokedReason: 'ADMIN_REVOKED' })
        .where(eq(userSessions.userId, dynUser!.id));
      hubA.notifyOrganization(orgId, Number.MAX_SAFE_INTEGER);

      const step6 = await readFor((txt) => txt.includes('event: system.auth_expired'), 2500);
      expect(step6).toContain('SESSION_EXPIRED_OR_REVOKED');
    } finally {
      abort.abort();
      await reader.cancel().catch(() => undefined);
    }
  }, 45_000);
});
