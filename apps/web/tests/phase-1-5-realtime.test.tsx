import { QueryClient } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '../src/shared/auth-store.js';
import { ConnectionStatusIndicator } from '../src/shared/realtime/ConnectionStatusIndicator.js';
import { invalidateQueriesForEvent } from '../src/shared/realtime/invalidation-map.js';
import { RealtimeSyncClient } from '../src/shared/realtime/realtime-sync-client.js';
import { useRealtimeStore } from '../src/shared/realtime/realtime.store.js';
import { createSseFrameParser, type ParsedSseEvent } from '../src/shared/realtime/sse-parser.js';

describe('Phase 1.5 Frontend Realtime Sync & SSE Parser Tests', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    useRealtimeStore.getState().resetRealtimeState();
    useAuthStore.getState().clearSession();
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.clear();
    }
  });

  it('parses chunked SSE frames, multi-line data, IDs, CRLF, and skips comments', () => {
    const events: ParsedSseEvent[] = [];
    const parser = createSseFrameParser((ev) => events.push(ev));

    parser.feed(': heartbeat 2026-12-03\r\n\r\n');
    expect(events).toHaveLength(0);

    parser.feed('id: v1.abc.sig\nevent: resource.');
    parser.feed('updated\ndata: {"eventType":"TASK_CREATED",\r\ndata: "seq":1}\n\n');

    expect(events).toEqual([
      {
        id: 'v1.abc.sig',
        event: 'resource.updated',
        data: '{"eventType":"TASK_CREATED",\n"seq":1}'
      }
    ]);
  });

  it('maps domain events centrally to shared Workspace and Virtual HQ query keys', () => {
    const queryClient = new QueryClient();
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');

    invalidateQueriesForEvent(queryClient, {
      eventType: 'TASK_CREATED',
      aggregateType: 'TASK',
      aggregateId: '01950000-0000-7000-8000-000000000011',
      departmentId: '01950000-0000-7000-8000-000000000022',
      projectId: '01950000-0000-7000-8000-000000000033'
    });

    const keys = invalidateSpy.mock.calls.map((c) => JSON.stringify(c[0]?.queryKey));
    expect(keys).toContain('["tasks"]');
    expect(keys).toContain('["task","01950000-0000-7000-8000-000000000011"]');
    expect(keys).toContain('["project","01950000-0000-7000-8000-000000000033"]');
    expect(keys).toContain('["department","01950000-0000-7000-8000-000000000022"]');
    expect(keys).toContain('["dashboard-overview"]');
    expect(keys).toContain('["headquarters"]');
    expect(keys).toContain('["activity-feed"]');

    invalidateSpy.mockClear();
    invalidateQueriesForEvent(queryClient, {
      eventType: 'NOTIFICATION_CREATED',
      aggregateType: 'NOTIFICATION',
      aggregateId: '01950000-0000-7000-8000-000000000044',
      departmentId: null,
      projectId: null
    });
    expect(invalidateSpy).toHaveBeenCalledTimes(1);
    expect(invalidateSpy.mock.calls[0]?.[0]?.queryKey).toEqual(['notifications']);
  });

  it('connects SSE via Bearer Authorization (never query token), deduplicates sequence wakeups, and updates ConnectionStatusIndicator', async () => {
    const orgId = '01950000-0000-7000-8000-000000000002';
    const userId = '01950000-0000-7000-8000-000000000001';

    useAuthStore.setState({
      status: 'authenticated',
      accessToken: 'memory_access_jwt_123',
      user: {
        id: userId,
        organizationId: orgId,
        email: 'owner@corp.local',
        fullName: 'Owner',
        avatarUrl: null,
        status: 'ACTIVE',
        roles: ['COMPANY_OWNER'],
        permissions: ['organization:read'],
        departmentScopes: [],
        lastLoginAt: null
      }
    });

    const encoder = new TextEncoder();
    const ssePayload = [
      'id: v1.c1.s1\nevent: system.connected\ndata: {"cursor":"v1.c1.s1","highWatermark":10,"valkeyStatus":"up"}\n\n',
      'id: v1.c2.s2\nevent: resource.updated\ndata: {"eventType":"TASK_CREATED","aggregateType":"TASK","aggregateId":"01950000-0000-7000-8000-0000000000aa","aggregateVersion":1,"organizationSequence":11,"departmentId":"01950000-0000-7000-8000-0000000000bb","projectId":"01950000-0000-7000-8000-0000000000cc","occurredAt":"2026-12-03T10:00:00Z","cursor":"v1.c2.s2"}\n\n',
      // Duplicate at-least-once wakeup for exact same sequence + eventType must be deduplicated cleanly
      'id: v1.c2.s2\nevent: resource.updated\ndata: {"eventType":"TASK_CREATED","aggregateType":"TASK","aggregateId":"01950000-0000-7000-8000-0000000000aa","aggregateVersion":1,"organizationSequence":11,"departmentId":"01950000-0000-7000-8000-0000000000bb","projectId":"01950000-0000-7000-8000-0000000000cc","occurredAt":"2026-12-03T10:00:00Z","cursor":"v1.c2.s2"}\n\n'
    ].join('');

    const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      expect(url).not.toContain('token=');
      const headers = new Headers(init?.headers);
      expect(headers.get('Authorization')).toBe('Bearer memory_access_jwt_123');

      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(encoder.encode(ssePayload));
          // Keep stream open cleanly until aborted
        }
      });

      return new Response(stream, {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' }
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const queryClient = new QueryClient();
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');
    const client = new RealtimeSyncClient(queryClient);
    try {
      render(<ConnectionStatusIndicator />);
      client.start(orgId, userId);

      await waitFor(() => {
        expect(useRealtimeStore.getState().status).toBe('CONNECTED');
        expect(useRealtimeStore.getState().lastCursor).toBe('v1.c2.s2');
        expect(screen.getByTestId('realtime-connection-indicator')).toHaveTextContent('Live');
      });

      // Expect invalidations happened ONLY ONCE (7 keys for TASK_CREATED, not 14 from duplicate)
      expect(invalidateSpy).toHaveBeenCalledTimes(7);
    } finally {
      client.stop();
    }
    expect(useRealtimeStore.getState().status).toBe('OFFLINE');
  });

  it('handles 410 STALE_CURSOR by resynchronizing all Workspace & HQ queries without crashing', async () => {
    const orgId = '01950000-0000-7000-8000-000000000002';
    const userId = '01950000-0000-7000-8000-000000000001';

    useAuthStore.setState({
      status: 'authenticated',
      accessToken: 'memory_access_jwt_123',
      user: {
        id: userId,
        organizationId: orgId,
        email: 'owner@corp.local',
        fullName: 'Owner',
        avatarUrl: null,
        status: 'ACTIVE',
        roles: ['COMPANY_OWNER'],
        permissions: ['organization:read'],
        departmentScopes: [],
        lastLoginAt: null
      }
    });

    window.sessionStorage.setItem(`ch_realtime_cursor:${orgId}:${userId}`, 'v1.stale.sig');

    let attempt = 0;
    const encoder = new TextEncoder();
    const fetchMock = vi.fn().mockImplementation(async () => {
      attempt += 1;
      if (attempt === 1) {
        return new Response(JSON.stringify({ code: 'STALE_CURSOR' }), { status: 410 });
      }
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(
            encoder.encode(
              'id: v1.fresh.sig\nevent: system.connected\ndata: {"cursor":"v1.fresh.sig","highWatermark":50,"valkeyStatus":"up"}\n\n'
            )
          );
        }
      });
      return new Response(stream, {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' }
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const queryClient = new QueryClient();
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');
    const client = new RealtimeSyncClient(queryClient);
    try {
      client.start(orgId, userId);

      await waitFor(() => {
        expect(attempt).toBeGreaterThanOrEqual(2);
        expect(useRealtimeStore.getState().status).toBe('CONNECTED');
        expect(useRealtimeStore.getState().lastCursor).toBe('v1.fresh.sig');
      });

      const invalidatedRoots = invalidateSpy.mock.calls.map((c) => JSON.stringify(c[0]?.queryKey));
      expect(invalidatedRoots).toContain('["headquarters"]');
      expect(invalidatedRoots).toContain('["projects"]');
      expect(invalidatedRoots).toContain('["tasks"]');
    } finally {
      client.stop();
    }
  });
});
