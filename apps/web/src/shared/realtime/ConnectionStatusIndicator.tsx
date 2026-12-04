import { Badge } from '@ch/ui';
import { RefreshCw, Wifi, WifiOff } from 'lucide-react';
import { useAuthStore } from '../auth-store.js';
import { useRealtimeStore } from './realtime.store.js';

export function ConnectionStatusIndicator() {
  const authStatus = useAuthStore((s) => s.status);
  const { status, lastSyncedAt, degradedReason } = useRealtimeStore();

  if (authStatus !== 'authenticated') {
    return null;
  }

  const label =
    status === 'CONNECTED'
      ? 'Live'
      : status === 'RESYNCING'
        ? 'Resyncing'
        : status === 'RECONNECTING'
          ? 'Reconnecting'
          : 'Offline';

  const variant =
    status === 'CONNECTED'
      ? 'success'
      : status === 'RESYNCING' || status === 'RECONNECTING'
        ? 'warning'
        : 'secondary';

  const title = lastSyncedAt
    ? `${degradedReason ?? `Realtime status: ${status}`} · Last sync ${new Date(lastSyncedAt).toLocaleTimeString()}`
    : degradedReason ?? `Realtime status: ${status}`;

  return (
    <Badge
      variant={variant}
      data-testid="realtime-connection-indicator"
      title={title}
      aria-label={`Realtime sync status: ${label}`}
      className="hidden h-7 items-center gap-1.5 px-2 text-[11px] sm:inline-flex"
    >
      {status === 'OFFLINE' ? (
        <WifiOff className="h-3 w-3" aria-hidden="true" />
      ) : status === 'RESYNCING' || status === 'RECONNECTING' ? (
        <RefreshCw className="h-3 w-3 animate-spin" aria-hidden="true" />
      ) : (
        <Wifi className="h-3 w-3" aria-hidden="true" />
      )}
      <span>{label}</span>
    </Badge>
  );
}
