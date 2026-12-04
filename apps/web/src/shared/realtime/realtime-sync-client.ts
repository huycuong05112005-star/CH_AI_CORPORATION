import type { EventsSinceResponseDto, SseWakeupPayloadDto } from '@ch/contracts';
import type { QueryClient } from '@tanstack/react-query';
import { APP_CONFIG, ApiClientError, apiFetch, refreshAuthSession } from '../api-client.js';
import { useAuthStore } from '../auth-store.js';
import {
  invalidateAllWorkspaceAndHqQueries,
  invalidateQueriesForEvent
} from './invalidation-map.js';
import { useRealtimeStore } from './realtime.store.js';
import { createSseFrameParser } from './sse-parser.js';

const MAX_SEEN_KEYS = 500;

function cursorStorageKey(orgId: string, userId: string): string {
  return `ch_realtime_cursor:${orgId}:${userId}`;
}

function readStoredCursor(orgId: string, userId: string): string | null {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return null;
    return window.sessionStorage.getItem(cursorStorageKey(orgId, userId));
  } catch {
    return null;
  }
}

function writeStoredCursor(orgId: string, userId: string, cursor: string | null): void {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return;
    const key = cursorStorageKey(orgId, userId);
    if (cursor) {
      window.sessionStorage.setItem(key, cursor);
    } else {
      window.sessionStorage.removeItem(key);
    }
  } catch {
    // Ignore storage quota or private mode failures
  }
}

export class RealtimeSyncClient {
  private readonly seenKeys: string[] = [];
  private readonly seenSet = new Set<string>();
  private running = false;
  private abortController: AbortController | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempt = 0;
  private activeOrgId: string | null = null;
  private activeUserId: string | null = null;

  constructor(private readonly queryClient: QueryClient) {}

  private markSeen(dedupKey: string): boolean {
    if (this.seenSet.has(dedupKey)) {
      return false;
    }
    this.seenSet.add(dedupKey);
    this.seenKeys.push(dedupKey);
    if (this.seenKeys.length > MAX_SEEN_KEYS) {
      const oldest = this.seenKeys.shift();
      if (oldest) {
        this.seenSet.delete(oldest);
      }
    }
    return true;
  }

  private updateCursor(cursor: string | null): void {
    useRealtimeStore.getState().setRealtimeState({ lastCursor: cursor });
    if (this.activeOrgId && this.activeUserId) {
      writeStoredCursor(this.activeOrgId, this.activeUserId, cursor);
    }
  }

  private clearCursor(): void {
    this.updateCursor(null);
  }

  private handleIncomingWakeup(payload: SseWakeupPayloadDto): void {
    if (payload.cursor) {
      this.updateCursor(payload.cursor);
    }
    const key = `${payload.organizationSequence}:${payload.aggregateId}:${payload.eventType}`;
    if (!this.markSeen(key)) {
      return;
    }
    invalidateQueriesForEvent(this.queryClient, payload);
    useRealtimeStore.getState().setRealtimeState({
      lastSyncedAt: new Date().toISOString()
    });
  }

  private async runCatchUp(cursor: string): Promise<boolean> {
    useRealtimeStore.getState().setRealtimeState({ status: 'RESYNCING' });
    let activeCursor: string | null = cursor;
    let hasMore = true;

    try {
      while (hasMore && this.running && activeCursor) {
        const page: EventsSinceResponseDto = await apiFetch<EventsSinceResponseDto>(
          `/events/since?cursor=${encodeURIComponent(activeCursor)}&limit=100`
        );
        for (const ev of page.events) {
          this.handleIncomingWakeup({
            eventType: ev.eventType,
            aggregateType: ev.aggregateType,
            aggregateId: ev.aggregateId,
            aggregateVersion: ev.aggregateVersion,
            organizationSequence: ev.organizationSequence,
            departmentId: ev.departmentId,
            projectId: ev.projectId,
            occurredAt: ev.occurredAt,
            cursor: ev.cursor
          });
        }
        if (page.nextCursor) {
          activeCursor = page.nextCursor;
          this.updateCursor(page.nextCursor);
        }
        hasMore = page.hasMore;
      }
    } catch (error) {
      if (error instanceof ApiClientError && error.status === 410) {
        useRealtimeStore.getState().setRealtimeState({
          status: 'RESYNCING',
          degradedReason: 'Resynchronizing stale state'
        });
        this.clearCursor();
        invalidateAllWorkspaceAndHqQueries(this.queryClient);
        return false;
      }
      throw error;
    }

    useRealtimeStore.getState().setRealtimeState({
      lastSyncedAt: new Date().toISOString()
    });
    return true;
  }

  start(orgId: string, userId: string): void {
    if (this.running && this.activeOrgId === orgId && this.activeUserId === userId) {
      return;
    }
    this.stop();
    this.running = true;
    this.activeOrgId = orgId;
    this.activeUserId = userId;
    this.seenSet.clear();
    this.seenKeys.length = 0;

    const stored = readStoredCursor(orgId, userId);
    useRealtimeStore.getState().setRealtimeState({
      status: 'RECONNECTING',
      lastCursor: stored,
      degradedReason: null
    });

    if (typeof window !== 'undefined') {
      window.addEventListener('online', this.handleOnline);
      window.addEventListener('offline', this.handleOffline);
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
    }

    void this.connectStream();
  }

  stop(): void {
    this.running = false;
    this.activeOrgId = null;
    this.activeUserId = null;
    this.reconnectAttempt = 0;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', this.handleOnline);
      window.removeEventListener('offline', this.handleOffline);
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    }
    useRealtimeStore.getState().resetRealtimeState();
  }

  private handleOnline = () => {
    if (!this.running) return;
    this.scheduleReconnectNow();
  };

  private handleOffline = () => {
    if (!this.running) return;
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }
    useRealtimeStore.getState().setRealtimeState({
      status: 'OFFLINE',
      degradedReason: 'Browser offline'
    });
  };

  private handleVisibilityChange = () => {
    if (!this.running || typeof document === 'undefined' || document.visibilityState !== 'visible') {
      return;
    }
    const { status, lastCursor } = useRealtimeStore.getState();
    if (status === 'CONNECTED' && lastCursor) {
      void this.runCatchUp(lastCursor)
        .then((ok) => {
          if (!this.running) return;
          if (!ok) {
            this.scheduleReconnectNow();
            return;
          }
          useRealtimeStore.getState().setRealtimeState({ status: 'CONNECTED' });
        })
        .catch(() => {
          this.scheduleReconnectNow();
        });
    } else if (status !== 'CONNECTED') {
      this.scheduleReconnectNow();
    }
  };

  private scheduleReconnectNow(): void {
    if (!this.running) return;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }
    this.reconnectAttempt = 0;
    void this.connectStream();
  }

  private scheduleReconnectBackoff(reason?: string): void {
    if (!this.running) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      useRealtimeStore.getState().setRealtimeState({
        status: 'OFFLINE',
        degradedReason: 'Browser offline'
      });
      return;
    }

    this.reconnectAttempt += 1;
    const delayMs = Math.min(15_000, 600 * Math.pow(2, Math.min(this.reconnectAttempt - 1, 5)));
    useRealtimeStore.getState().setRealtimeState({
      status: 'RECONNECTING',
      ...(reason ? { degradedReason: reason } : {})
    });

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.running) {
        void this.connectStream();
      }
    }, delayMs);
  }

  private async connectStream(): Promise<void> {
    if (!this.running) return;

    const token = useAuthStore.getState().accessToken;
    if (!token) {
      useRealtimeStore.getState().setRealtimeState({ status: 'OFFLINE' });
      return;
    }

    const controller = new AbortController();
    this.abortController = controller;

    const currentCursor = useRealtimeStore.getState().lastCursor;
    const headers = new Headers({
      Accept: 'text/event-stream',
      Authorization: `Bearer ${token}`
    });
    if (currentCursor) {
      headers.set('Last-Event-ID', currentCursor);
    }

    try {
      const response = await fetch(`${APP_CONFIG.apiBaseUrl}/events/stream`, {
        method: 'GET',
        credentials: 'include',
        headers,
        signal: controller.signal
      });

      if (response.status === 401) {
        const refreshed = await refreshAuthSession();
        if (refreshed?.accessToken && this.running) {
          void this.connectStream();
          return;
        }
        useRealtimeStore.getState().setRealtimeState({ status: 'OFFLINE' });
        return;
      }

      if (response.status === 410) {
        // Stale cursor -> clear cursor and perform full resynchronization before reconnecting
        useRealtimeStore.getState().setRealtimeState({
          status: 'RESYNCING',
          degradedReason: 'Resynchronizing stale state'
        });
        this.clearCursor();
        invalidateAllWorkspaceAndHqQueries(this.queryClient);
        if (this.running) {
          this.reconnectAttempt = 0;
          void this.connectStream();
        }
        return;
      }

      if (!response.ok) {
        this.scheduleReconnectBackoff(`HTTP ${response.status}`);
        return;
      }

      if (!response.body || typeof response.body.getReader !== 'function') {
        useRealtimeStore.getState().setRealtimeState({
          status: 'OFFLINE',
          degradedReason: 'Streaming not supported in environment'
        });
        return;
      }

      const parser = createSseFrameParser((frame) => {
        if (!this.running) return;
        if (frame.id) {
          this.updateCursor(frame.id);
        }

        if (frame.event === 'system.connected') {
          try {
            const parsed = JSON.parse(frame.data) as {
              cursor?: string;
              valkeyStatus?: 'up' | 'reconnecting' | 'down';
            };
            if (parsed.cursor) {
              this.updateCursor(parsed.cursor);
            }
            const degraded = parsed.valkeyStatus && parsed.valkeyStatus !== 'up';
            useRealtimeStore.getState().setRealtimeState({
              status: degraded ? 'RECONNECTING' : 'CONNECTED',
              valkeyStatus: parsed.valkeyStatus ?? 'up',
              degradedReason: degraded ? 'Realtime pub/sub recovering' : null,
              lastSyncedAt: new Date().toISOString()
            });
          } catch {
            useRealtimeStore.getState().setRealtimeState({ status: 'CONNECTED' });
          }
          this.reconnectAttempt = 0;
          return;
        }

        if (frame.event === 'system.status') {
          try {
            const parsed = JSON.parse(frame.data) as {
              valkeyStatus?: 'up' | 'reconnecting' | 'down';
            };
            const valkeyStatus = parsed.valkeyStatus ?? 'down';
            useRealtimeStore.getState().setRealtimeState({
              status: valkeyStatus === 'up' ? 'CONNECTED' : 'RECONNECTING',
              valkeyStatus,
              degradedReason: valkeyStatus === 'up' ? null : 'Realtime distribution degraded'
            });
          } catch {
            // Ignore malformed status frame
          }
          return;
        }

        if (frame.event === 'system.cursor') {
          if (frame.id) {
            this.updateCursor(frame.id);
          }
          return;
        }

        if (frame.event === 'system.resync_required') {
          useRealtimeStore.getState().setRealtimeState({ status: 'RESYNCING' });
          this.clearCursor();
          invalidateAllWorkspaceAndHqQueries(this.queryClient);
          controller.abort();
          if (this.running) {
            this.reconnectAttempt = 0;
            void this.connectStream();
          }
          return;
        }

        if (frame.event === 'system.auth_expired') {
          controller.abort();
          void refreshAuthSession().then((refreshed) => {
            if (refreshed?.accessToken && this.running) {
              void this.connectStream();
            }
          });
          return;
        }

        if (frame.event === 'resource.updated') {
          try {
            const payload = JSON.parse(frame.data) as SseWakeupPayloadDto;
            this.handleIncomingWakeup(payload);
            useRealtimeStore.getState().setRealtimeState({ status: 'CONNECTED' });
          } catch {
            // Ignore malformed payload
          }
        }
      });

      const reader = response.body.getReader();
      const decoder = new TextDecoder();

      while (this.running && !controller.signal.aborted) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          parser.feed(decoder.decode(value, { stream: true }));
        }
      }

      if (this.running && !controller.signal.aborted) {
        this.scheduleReconnectBackoff('Stream closed');
      }
    } catch (error) {
      if (!this.running || controller.signal.aborted) {
        return;
      }
      this.scheduleReconnectBackoff(error instanceof Error ? error.message : 'Stream disconnected');
    }
  }
}
