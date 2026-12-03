import { describe, expect, it } from 'vitest';
import type { EnvService } from '../src/bootstrap/env.service.js';
import {
  buildCompactOutboxPayload,
  classifyRelayError,
  computeRetryBackoffMs,
  sanitizeRelayErrorMessage,
  validateVisibilityInvariant
} from '../src/modules/outbox/domain/outbox-rules.js';
import { CursorService } from '../src/modules/realtime/domain/cursor.service.js';

function createMockEnvService(): EnvService {
  return {
    env: {
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      APP_NAME: 'CH AI CORPORATION',
      PORT: 4000,
      HOST: '127.0.0.1',
      CORS_ORIGIN: 'http://localhost:5173',
      DATABASE_URL: 'postgresql://u:p@127.0.0.1:5432/db',
      VALKEY_URL: 'valkey://127.0.0.1:6379',
      STORAGE_DRIVER: 'local',
      LOCAL_STORAGE_ROOT: './.local-storage/objects',
      STORAGE_MAX_FILE_SIZE_BYTES: 26_214_400,
      JWT_ACCESS_SECRET: 'unit_test_secret_key_for_hmac_validation_32_chars_min',
      JWT_ACCESS_TTL_SECONDS: 900,
      REFRESH_TOKEN_TTL_SECONDS: 604_800,
      COOKIE_SECURE: false,
      OUTBOX_RELAY_POLL_INTERVAL_MS: 250,
      OUTBOX_RELAY_BATCH_SIZE: 50,
      OUTBOX_RELAY_MAX_ATTEMPTS: 8,
      OUTBOX_RELAY_LEASE_SECONDS: 30,
      OUTBOX_RETENTION_HOURS: 168,
      OUTBOX_CLEANUP_INTERVAL_SECONDS: 3600,
      VALKEY_CHANNEL_PREFIX: 'ch_ai',
      SSE_HEARTBEAT_INTERVAL_MS: 20000,
      SSE_CURSOR_HMAC_SECRET: 'unit_test_cursor_hmac_secret_32_chars_minimum_ok'
    },
    isDevelopment: false
  } as unknown as EnvService;
}

describe('Phase 1.5 Outbox & Cursor Unit Rules', () => {
  it('builds compact non-leaky Zod-validated outbox payloads', () => {
    const payload = buildCompactOutboxPayload({
      eventId: '01950000-0000-7000-8000-000000000010',
      eventType: 'TASK_STATUS_CHANGED',
      organizationId: '01950000-0000-7000-8000-000000000001',
      organizationSequence: 42,
      aggregateType: 'TASK',
      aggregateId: '01950000-0000-7000-8000-000000000020',
      aggregateVersion: 3,
      occurredAt: new Date('2026-12-03T10:00:00.000Z'),
      departmentId: '01950000-0000-7000-8000-000000000030',
      projectId: '01950000-0000-7000-8000-000000000040'
    });

    expect(payload.eventVersion).toBe(1);
    expect(payload.organizationSequence).toBe(42);
    expect(Object.keys(payload).sort()).toEqual([
      'aggregateId',
      'aggregateType',
      'aggregateVersion',
      'departmentId',
      'eventId',
      'eventType',
      'eventVersion',
      'occurredAt',
      'organizationId',
      'organizationSequence',
      'projectId'
    ]);
  });

  it('enforces visibility scope required target identifiers', () => {
    expect(() => validateVisibilityInvariant('USER', {})).toThrow(/targetUserId/);
    expect(() => validateVisibilityInvariant('PROJECT', {})).toThrow(/projectId/);
    expect(() => validateVisibilityInvariant('DEPARTMENT', {})).toThrow(/departmentId/);
    expect(() =>
      validateVisibilityInvariant('USER', {
        targetUserId: '01950000-0000-7000-8000-000000000005'
      })
    ).not.toThrow();
  });

  it('calculates bounded exponential backoff and sanitizes secret substrings in relay errors', () => {
    expect(computeRetryBackoffMs(1, 500, 10_000)).toBe(500);
    expect(computeRetryBackoffMs(2, 500, 10_000)).toBe(1_000);
    expect(computeRetryBackoffMs(5, 500, 10_000)).toBe(8_000);
    expect(computeRetryBackoffMs(8, 500, 10_000)).toBe(10_000);

    expect(classifyRelayError(new Error('Valkey ECONNREFUSED 127.0.0.1:6379'))).toBe(
      'TRANSIENT_INFRA'
    );

    const sanitized = sanitizeRelayErrorMessage(
      new Error(
        'Failed connecting valkey://user:secretpass@127.0.0.1:6379 with Authorization: Bearer top.secret.jwt'
      )
    );
    expect(sanitized).not.toContain('secretpass');
    expect(sanitized).not.toContain('top.secret.jwt');
    expect(sanitized).toContain('[REDACTED_VALKEY_URL]');
    expect(sanitized).toContain('Bearer [REDACTED]');
  });

  it('encodes, verifies, and rejects tampered, malformed, unsupported-version, and cross-org cursors', () => {
    const cursorService = new CursorService(createMockEnvService());
    const org1 = '01950000-0000-7000-8000-000000000001';
    const org2 = '01950000-0000-7000-8000-000000000002';

    const valid = cursorService.encode(org1, 125);
    const decoded = cursorService.decodeAndVerify(valid, org1);
    expect(decoded).toEqual({
      version: 1,
      organizationId: org1,
      sequence: 125
    });

    // Tampered signature
    const tampered = `${valid.slice(0, -4)}XXXX`;
    expect(() => cursorService.decodeAndVerify(tampered, org1)).toThrow(/integrity verification/i);

    // Cross-organization cursor rejection
    expect(() => cursorService.decodeAndVerify(valid, org2)).toThrow(
      /does not belong to the authenticated organization/i
    );

    // Unsupported version
    const unsupported = `v99.${valid.split('.')[1]}.${valid.split('.')[2]}`;
    expect(() => cursorService.decodeAndVerify(unsupported, org1)).toThrow(/Unsupported/);

    // Malformed format
    expect(() => cursorService.decodeAndVerify('bad-cursor', org1)).toThrow(/Malformed/);
  });
});
