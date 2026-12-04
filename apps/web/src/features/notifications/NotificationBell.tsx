import type { NotificationDto } from '@ch/contracts';
import { Badge, Button, Card } from '@ch/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { apiFetch, apiFetchPaginated } from '../../shared/api-client.js';
import { useAuthStore } from '../../shared/auth-store.js';
import { useRealtimeStore } from '../../shared/realtime/realtime.store.js';

export function NotificationBell() {
  const authStatus = useAuthStore((s) => s.status);
  const realtimeStatus = useRealtimeStore((s) => s.status);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);

  const unreadQuery = useQuery({
    queryKey: ['notifications', 'unread-count'],
    queryFn: () => apiFetch<{ unreadCount: number }>('/notifications/unread-count'),
    enabled: authStatus === 'authenticated',
    refetchInterval: authStatus === 'authenticated' && realtimeStatus !== 'CONNECTED' ? 30_000 : false
  });

  const listQuery = useQuery({
    queryKey: ['notifications', 'list'],
    queryFn: () => apiFetchPaginated<NotificationDto>('/notifications?limit=15'),
    enabled: authStatus === 'authenticated' && open
  });

  const markReadMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch<NotificationDto>(`/notifications/${id}/read`, { method: 'POST' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    }
  });

  const markAllMutation = useMutation({
    mutationFn: () => apiFetch<{ markedCount: number }>('/notifications/read-all', { method: 'POST' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    }
  });

  useEffect(() => {
    if (!open || authStatus !== 'authenticated') return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, authStatus]);

  if (authStatus !== 'authenticated') {
    return null;
  }

  const unreadCount = unreadQuery.data?.unreadCount ?? 0;

  const handleNotificationClick = (item: NotificationDto) => {
    if (!item.readAt) {
      markReadMutation.mutate(item.id);
    }
    setOpen(false);
    if (item.relatedResourceType === 'PROJECT' && item.relatedResourceId) {
      void navigate(`/projects/${item.relatedResourceId}`);
    } else if (item.relatedResourceType === 'TASK' && item.relatedResourceId) {
      void navigate(`/tasks/${item.relatedResourceId}`);
    }
  };

  return (
    <div className="relative">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={`Notifications (${unreadCount} unread)`}
      >
        <Bell className="h-4 w-4" aria-hidden="true" />
        {unreadCount > 0 && (
          <span
            data-testid="unread-notification-badge"
            className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white"
          >
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </Button>

      {open && (
        <Card
          role="region"
          aria-label="Notification Center"
          className="absolute right-0 z-50 mt-2 w-80 max-w-[92vw] shadow-xl sm:w-96"
        >
          <div className="flex items-center justify-between border-b border-border px-3 py-2.5">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold">Notifications</span>
              {unreadCount > 0 && <Badge variant="secondary">{unreadCount} unread</Badge>}
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={unreadCount === 0 || markAllMutation.isPending}
              onClick={() => markAllMutation.mutate()}
            >
              <CheckCheck className="h-3.5 w-3.5" />
              Mark all read
            </Button>
          </div>

          <div className="max-h-96 divide-y divide-border overflow-y-auto">
            {listQuery.isLoading ? (
              <p className="p-4 text-xs text-muted-foreground">Loading notifications...</p>
            ) : listQuery.data && listQuery.data.items.length > 0 ? (
              listQuery.data.items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNotificationClick(item)}
                  className={`flex w-full flex-col gap-1 px-3 py-2.5 text-left text-xs transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    item.readAt ? 'bg-muted/25' : 'bg-primary/5'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-foreground">{item.title}</span>
                    {!item.readAt && (
                      <span className="h-2 w-2 shrink-0 rounded-full bg-primary" />
                    )}
                  </div>
                  <p className="line-clamp-2 text-muted-foreground">{item.description}</p>
                  <span className="text-[10px] text-muted-foreground">
                    {new Date(item.createdAt).toLocaleString()}
                  </span>
                </button>
              ))
            ) : (
              <p className="p-4 text-center text-xs text-muted-foreground">
                No notifications yet.
              </p>
            )}
          </div>
        </Card>
      )}
    </div>
  );
}
