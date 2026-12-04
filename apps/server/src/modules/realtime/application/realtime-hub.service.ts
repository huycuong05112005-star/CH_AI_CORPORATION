import { randomUUID } from 'node:crypto';
import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { ValkeyService } from '../../../infrastructure/valkey/valkey.service.js';
import { OutboxMetricsService } from '../../outbox/application/outbox-metrics.service.js';

export interface HubConnectionEntry {
  connectionId: string;
  organizationId: string;
  userId: string;
  pendingWakeup: boolean;
  onWakeup: (latestSequence: number) => void;
  onValkeyStatusChange?: (status: 'up' | 'reconnecting' | 'down', reconnected: boolean) => void;
  onShutdown?: () => void;
}

@Injectable()
export class RealtimeHubService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RealtimeHubService.name);
  private readonly connectionsByOrg = new Map<string, Set<HubConnectionEntry>>();
  private unsubscribeValkey: (() => Promise<void>) | null = null;

  constructor(
    private readonly valkeyService: ValkeyService,
    private readonly metricsService: OutboxMetricsService
  ) {}

  onModuleInit(): void {
    // Share ONE Valkey Pub/Sub subscriber across all connected SSE clients on this API instance
    this.unsubscribeValkey = this.valkeyService.subscribeOrgWakeups(
      (msg) => {
        this.notifyOrganization(msg.organizationId, msg.latestSequence);
      },
      (status, reconnected) => {
        this.metricsService.setValkeySubscriberStatus(status);
        for (const orgConnections of this.connectionsByOrg.values()) {
          for (const entry of orgConnections) {
            entry.onValkeyStatusChange?.(status, reconnected);
            if (reconnected) {
              entry.pendingWakeup = true;
              entry.onWakeup(Number.MAX_SAFE_INTEGER);
            }
          }
        }
        if (reconnected) {
          this.logger.log('Valkey subscriber recovered; triggered catch-up on active SSE streams');
        }
      }
    );
  }

  async onModuleDestroy(): Promise<void> {
    if (this.unsubscribeValkey) {
      await this.unsubscribeValkey().catch(() => undefined);
      this.unsubscribeValkey = null;
    }
    for (const orgSet of this.connectionsByOrg.values()) {
      for (const entry of orgSet) {
        entry.onShutdown?.();
      }
    }
    this.connectionsByOrg.clear();
  }

  registerConnection(
    organizationId: string,
    userId: string,
    onWakeup: (latestSequence: number) => void,
    onValkeyStatusChange?: (status: 'up' | 'reconnecting' | 'down', reconnected: boolean) => void,
    onShutdown?: () => void
  ): HubConnectionEntry {
    const entry: HubConnectionEntry = {
      connectionId: randomUUID(),
      organizationId,
      userId,
      pendingWakeup: false,
      onWakeup,
      onValkeyStatusChange,
      onShutdown
    };

    let orgSet = this.connectionsByOrg.get(organizationId);
    if (!orgSet) {
      orgSet = new Set<HubConnectionEntry>();
      this.connectionsByOrg.set(organizationId, orgSet);
    }
    orgSet.add(entry);
    this.metricsService.incrementActiveConnections();
    return entry;
  }

  unregisterConnection(entry: HubConnectionEntry): void {
    const orgSet = this.connectionsByOrg.get(entry.organizationId);
    if (!orgSet) return;
    if (orgSet.delete(entry)) {
      this.metricsService.decrementActiveConnections();
    }
    if (orgSet.size === 0) {
      this.connectionsByOrg.delete(entry.organizationId);
    }
  }

  notifyOrganization(organizationId: string, latestSequence: number): void {
    const orgSet = this.connectionsByOrg.get(organizationId);
    if (!orgSet || orgSet.size === 0) return;

    for (const entry of orgSet) {
      entry.pendingWakeup = true;
      entry.onWakeup(latestSequence);
    }
  }

  getActiveConnectionCount(organizationId?: string): number {
    if (organizationId) {
      return this.connectionsByOrg.get(organizationId)?.size ?? 0;
    }
    let total = 0;
    for (const set of this.connectionsByOrg.values()) {
      total += set.size;
    }
    return total;
  }
}
