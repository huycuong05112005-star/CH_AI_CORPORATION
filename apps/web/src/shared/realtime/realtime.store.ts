import type { ConnectionStatus } from '@ch/contracts';
import { create } from 'zustand';

interface RealtimeState {
  status: ConnectionStatus;
  lastSyncedAt: string | null;
  lastCursor: string | null;
  valkeyStatus: 'up' | 'reconnecting' | 'down' | null;
  degradedReason: string | null;

  setRealtimeState: (
    partial: Partial<{
      status: ConnectionStatus;
      lastSyncedAt: string | null;
      lastCursor: string | null;
      valkeyStatus: 'up' | 'reconnecting' | 'down' | null;
      degradedReason: string | null;
    }>
  ) => void;
  resetRealtimeState: () => void;
}

export const useRealtimeStore = create<RealtimeState>((set) => ({
  status: 'OFFLINE',
  lastSyncedAt: null,
  lastCursor: null,
  valkeyStatus: null,
  degradedReason: null,

  setRealtimeState: (partial) => set((state) => ({ ...state, ...partial })),
  resetRealtimeState: () =>
    set({
      status: 'OFFLINE',
      lastSyncedAt: null,
      lastCursor: null,
      valkeyStatus: null,
      degradedReason: null
    })
}));
