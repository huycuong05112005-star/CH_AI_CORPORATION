import { ServiceUnavailableException } from '@nestjs/common';
import type { DatabasePool } from '@ch/database';
import { describe, expect, it, vi } from 'vitest';
import { EnvService } from '../src/bootstrap/env.service.js';
import type { ObjectStoragePort } from '../src/infrastructure/storage/object-storage.port.js';
import type { ValkeyService } from '../src/infrastructure/valkey/valkey.service.js';
import { HealthController } from '../src/modules/health/health.controller.js';
import { HealthService } from '../src/modules/health/health.service.js';

function createTestHarness(opts: {
  pgConnected: boolean;
  pgvectorEnabled: boolean;
  valkeyConnected: boolean;
  storageHealthy?: boolean;
}) {
  const envService = EnvService.fromRaw({
    NODE_ENV: 'test',
    DATABASE_URL: 'postgresql://ch_ai_app:test@127.0.0.1:5432/ch_ai_corp',
    VALKEY_URL: 'valkey://127.0.0.1:6379'
  });

  const pool = {
    query: opts.pgConnected
      ? vi.fn().mockResolvedValue({ rows: [{ vector_enabled: opts.pgvectorEnabled }] })
      : vi.fn().mockRejectedValue(new Error('ECONNREFUSED'))
  } as unknown as DatabasePool;

  const valkeyService = {
    checkHealth: vi.fn().mockResolvedValue({
      connected: opts.valkeyConnected,
      latencyMs: 1.2,
      ...(opts.valkeyConnected ? {} : { error: 'Valkey unreachable' })
    })
  } as unknown as ValkeyService;

  const storage = {
    checkHealth: vi.fn().mockResolvedValue({
      healthy: opts.storageHealthy ?? true,
      driver: 'local' as const,
      detail: 'Writable'
    })
  } as unknown as ObjectStoragePort;

  const service = new HealthService(envService, pool, valkeyService, storage);
  const controller = new HealthController(service);
  return { service, controller };
}

describe('HealthController & HealthService', () => {
  it('returns liveness status', () => {
    const { controller } = createTestHarness({
      pgConnected: true,
      pgvectorEnabled: true,
      valkeyConnected: true
    });
    const live = controller.getLive();
    expect(live.status).toBe('alive');
  });

  it('rejects readiness with 503 when PostgreSQL is unavailable', async () => {
    const { controller } = createTestHarness({
      pgConnected: false,
      pgvectorEnabled: false,
      valkeyConnected: true
    });
    await expect(controller.getReady()).rejects.toThrow(ServiceUnavailableException);
  });

  it('reports readiness as true when PostgreSQL + pgvector are ready even if Valkey is down', async () => {
    const { controller } = createTestHarness({
      pgConnected: true,
      pgvectorEnabled: true,
      valkeyConnected: false
    });
    const ready = await controller.getReady();
    expect(ready.ready).toBe(true);
    expect(ready.databaseReady).toBe(true);
    expect(ready.valkeyStatus).toBe('down');
  });

  it('returns degraded system health when Valkey is down but DB and storage are up', async () => {
    const { controller } = createTestHarness({
      pgConnected: true,
      pgvectorEnabled: true,
      valkeyConnected: false
    });
    const health = await controller.getHealth();
    expect(health.status).toBe('degraded');
    expect(health.dependencies.postgres.status).toBe('up');
    expect(health.dependencies.valkey.status).toBe('down');
  });
});
