import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import { Valkey } from 'iovalkey';
import { EnvService } from '../../bootstrap/env.service.js';

export interface ValkeyHealthResult {
  connected: boolean;
  latencyMs: number;
  error?: string;
}

@Injectable()
export class ValkeyService implements OnModuleDestroy {
  private readonly client: Valkey;

  constructor(envService: EnvService) {
    this.client = new Valkey(envService.env.VALKEY_URL, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      connectTimeout: 2_000,
      retryStrategy: () => null
    });
    // Prevent unhandled error event crashes when Valkey is temporarily unreachable
    this.client.on('error', () => undefined);
  }

  getClient(): Valkey {
    return this.client;
  }

  async checkHealth(): Promise<ValkeyHealthResult> {
    const startedAt = performance.now();
    try {
      if (this.client.status === 'wait') {
        await this.client.connect();
      }
      const pong = await this.client.ping();
      const latencyMs = Math.round((performance.now() - startedAt) * 100) / 100;
      return {
        connected: pong === 'PONG',
        latencyMs
      };
    } catch (error) {
      const latencyMs = Math.round((performance.now() - startedAt) * 100) / 100;
      return {
        connected: false,
        latencyMs,
        error: error instanceof Error ? error.message : 'Valkey unavailable'
      };
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.client.status !== 'end') {
      await this.client.quit().catch(() => {
        this.client.disconnect();
      });
    }
  }
}
