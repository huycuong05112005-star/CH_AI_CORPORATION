import { Inject, Injectable } from '@nestjs/common';
import type { SystemHealthResponse } from '@ch/contracts';
import { checkDatabaseHealth, type DatabasePool } from '@ch/database';
import { EnvService } from '../../bootstrap/env.service.js';
import { DATABASE_POOL } from '../../infrastructure/database/database.module.js';
import {
  OBJECT_STORAGE_PORT,
  type ObjectStoragePort
} from '../../infrastructure/storage/object-storage.port.js';
import { ValkeyService } from '../../infrastructure/valkey/valkey.service.js';

export interface ReadinessResponse {
  ready: boolean;
  databaseReady: boolean;
  pgvectorEnabled: boolean;
  valkeyStatus: 'up' | 'down';
  storageReady: boolean;
  timestamp: string;
}

@Injectable()
export class HealthService {
  constructor(
    private readonly envService: EnvService,
    @Inject(DATABASE_POOL) private readonly pool: DatabasePool,
    private readonly valkeyService: ValkeyService,
    @Inject(OBJECT_STORAGE_PORT) private readonly storage: ObjectStoragePort
  ) {}

  getLiveness() {
    return {
      status: 'alive' as const,
      timestamp: new Date().toISOString()
    };
  }

  async getReadiness(): Promise<ReadinessResponse> {
    const [db, valkey, storage] = await Promise.all([
      checkDatabaseHealth(this.pool),
      this.valkeyService.checkHealth(),
      this.storage.checkHealth()
    ]);

    const databaseReady = db.connected && db.pgvectorEnabled;

    return {
      ready: databaseReady && storage.healthy,
      databaseReady,
      pgvectorEnabled: db.pgvectorEnabled,
      valkeyStatus: valkey.connected ? 'up' : 'down',
      storageReady: storage.healthy,
      timestamp: new Date().toISOString()
    };
  }

  async getSystemHealth(): Promise<SystemHealthResponse> {
    const [db, valkey, storage] = await Promise.all([
      checkDatabaseHealth(this.pool),
      this.valkeyService.checkHealth(),
      this.storage.checkHealth()
    ]);

    const dbUp = db.connected && db.pgvectorEnabled;
    const status: SystemHealthResponse['status'] = !dbUp || !storage.healthy
      ? 'error'
      : valkey.connected
        ? 'ok'
        : 'degraded';

    return {
      status,
      appName: this.envService.env.APP_NAME,
      environment: this.envService.env.NODE_ENV,
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
      dependencies: {
        postgres: {
          status: dbUp ? 'up' : db.connected ? 'degraded' : 'down',
          latencyMs: db.latencyMs,
          pgvectorEnabled: db.pgvectorEnabled,
          ...(db.error ? { detail: db.error } : {})
        },
        valkey: {
          status: valkey.connected ? 'up' : 'down',
          latencyMs: valkey.latencyMs,
          ...(valkey.error ? { detail: valkey.error } : {})
        },
        storage: {
          status: storage.healthy ? 'up' : 'down',
          driver: storage.driver,
          ...(storage.detail ? { detail: storage.detail } : {})
        }
      }
    };
  }
}
