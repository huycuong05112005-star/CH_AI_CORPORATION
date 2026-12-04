import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import { Valkey } from 'iovalkey';
import { EnvService } from '../../bootstrap/env.service.js';

export interface ValkeyHealthResult {
  connected: boolean;
  latencyMs: number;
  error?: string;
}

export type ValkeySubscriberState = 'up' | 'reconnecting' | 'down';

export interface ValkeyWakeupMessage {
  type: 'WAKEUP';
  organizationId: string;
  latestSequence: number;
}

@Injectable()
export class ValkeyService implements OnModuleDestroy {
  private readonly client: Valkey;
  private readonly channelPrefix: string;
  private readonly valkeyUrl: string;
  private readonly subscriberCleanups: Array<() => Promise<void>> = [];

  constructor(envService: EnvService) {
    this.valkeyUrl = envService.env.VALKEY_URL;
    this.channelPrefix = `${envService.env.VALKEY_CHANNEL_PREFIX}:${envService.env.NODE_ENV}`;
    this.client = new Valkey(this.valkeyUrl, {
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

  getChannelPrefix(): string {
    return this.channelPrefix;
  }

  getOrgWakeupChannel(organizationId: string): string {
    return `${this.channelPrefix}:realtime:org:${organizationId}`;
  }

  getWakeupPattern(): string {
    return `${this.channelPrefix}:realtime:org:*`;
  }

  getWorkerHeartbeatKey(): string {
    return `${this.channelPrefix}:worker:outbox-relay:heartbeat`;
  }

  async publishOrgWakeup(organizationId: string, latestSequence: number): Promise<void> {
    if (this.client.status === 'wait' || this.client.status === 'end') {
      await this.client.connect();
    }
    const payload: ValkeyWakeupMessage = {
      type: 'WAKEUP',
      organizationId,
      latestSequence
    };
    await this.client.publish(this.getOrgWakeupChannel(organizationId), JSON.stringify(payload));
  }

  async recordWorkerHeartbeat(workerId: string, ttlSeconds = 15): Promise<void> {
    try {
      if (this.client.status === 'wait') {
        await this.client.connect();
      }
      await this.client.set(
        this.getWorkerHeartbeatKey(),
        JSON.stringify({ workerId, seenAt: new Date().toISOString() }),
        'EX',
        ttlSeconds
      );
    } catch {
      // Heartbeat writes are best-effort; relay continues using PostgreSQL
    }
  }

  async clearWorkerHeartbeat(workerId: string): Promise<void> {
    try {
      if (this.client.status !== 'ready') return;
      const raw = await this.client.get(this.getWorkerHeartbeatKey());
      if (raw && raw.includes(workerId)) {
        await this.client.del(this.getWorkerHeartbeatKey());
      }
    } catch {
      // Ignore cleanup errors during shutdown
    }
  }

  async isWorkerHeartbeatAlive(): Promise<boolean> {
    try {
      if (this.client.status === 'wait') {
        await this.client.connect();
      }
      const val = await this.client.get(this.getWorkerHeartbeatKey());
      return Boolean(val);
    } catch {
      return false;
    }
  }

  /**
   * Maintains one dedicated Pub/Sub connection separate from normal command client.
   * Calls onStateChange('up', true) on reconnect so active SSE streams trigger PostgreSQL catch-up.
   */
  subscribeOrgWakeups(
    onMessage: (msg: ValkeyWakeupMessage) => void,
    onStateChange?: (state: ValkeySubscriberState, reconnected: boolean) => void
  ): () => Promise<void> {
    let closed = false;
    let connectedOnce = false;
    let needsRecoveryCatchup = false;

    const sub = new Valkey(this.valkeyUrl, {
      lazyConnect: true,
      maxRetriesPerRequest: null,
      enableOfflineQueue: false,
      connectTimeout: 2_500,
      retryStrategy: (attempt) => {
        if (closed) return null;
        return Math.min(3_000, 150 * Math.pow(2, Math.min(attempt, 5)));
      }
    });

    const pattern = this.getWakeupPattern();

    sub.on('ready', () => {
      if (closed) return;
      void sub
        .psubscribe(pattern)
        .then(() => {
          const recovered = connectedOnce && needsRecoveryCatchup;
          connectedOnce = true;
          needsRecoveryCatchup = false;
          onStateChange?.('up', recovered);
        })
        .catch(() => {
          needsRecoveryCatchup = true;
          onStateChange?.('reconnecting', false);
        });
    });

    sub.on('reconnecting', () => {
      if (closed) return;
      needsRecoveryCatchup = true;
      onStateChange?.('reconnecting', false);
    });

    sub.on('close', () => {
      if (closed) return;
      needsRecoveryCatchup = true;
      onStateChange?.('down', false);
    });

    sub.on('error', () => {
      if (closed) return;
      needsRecoveryCatchup = true;
      onStateChange?.('reconnecting', false);
    });

    sub.on('pmessage', (_pattern, _channel, rawMessage) => {
      if (closed) return;
      try {
        const parsed = JSON.parse(rawMessage) as Partial<ValkeyWakeupMessage>;
        if (
          parsed.type === 'WAKEUP' &&
          typeof parsed.organizationId === 'string' &&
          typeof parsed.latestSequence === 'number'
        ) {
          onMessage({
            type: 'WAKEUP',
            organizationId: parsed.organizationId,
            latestSequence: parsed.latestSequence
          });
        }
      } catch {
        // Ignore malformed non-wakeup messages
      }
    });

    void sub.connect().catch(() => {
      if (!closed) {
        needsRecoveryCatchup = true;
        onStateChange?.('down', false);
      }
    });

    const cleanup = async () => {
      closed = true;
      sub.removeAllListeners();
      if (sub.status !== 'end') {
        await sub.quit().catch(() => {
          sub.disconnect();
        });
      }
    };

    this.subscriberCleanups.push(cleanup);
    return cleanup;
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
    for (const cleanup of this.subscriberCleanups) {
      await cleanup().catch(() => undefined);
    }
    this.subscriberCleanups.length = 0;

    if (this.client.status !== 'end') {
      await this.client.quit().catch(() => {
        this.client.disconnect();
      });
    }
  }
}
