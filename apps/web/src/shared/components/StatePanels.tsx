import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from '@ch/ui';
import type {
  AgentConfigStatus,
  AgentTier,
  PaginationMeta,
  ProjectPriority,
  ProjectStatus,
  TaskStatus
} from '@ch/contracts';
import { AlertCircle, ChevronLeft, ChevronRight, Lock, X } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import { ApiClientError, getApiErrorMessage } from '../api-client.js';

export function ErrorBanner({
  error,
  title = 'Request Error'
}: {
  error: unknown;
  title?: string;
}) {
  if (!error) return null;
  if (error instanceof ApiClientError && error.status === 403) {
    return (
      <Card className="border-amber-500/40 bg-amber-500/5" role="alert">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-sm text-amber-700 dark:text-amber-300">
            <Lock className="h-4 w-4" />
            Insufficient Permissions (403)
          </CardTitle>
          <CardDescription>{getApiErrorMessage(error)}</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <Card className="border-rose-500/40 bg-rose-500/5" role="alert">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-sm text-rose-700 dark:text-rose-300">
          <AlertCircle className="h-4 w-4" />
          {title}
        </CardTitle>
        <CardDescription>{getApiErrorMessage(error)}</CardDescription>
      </CardHeader>
    </Card>
  );
}

export function LoadingCard({ label = 'Loading data...' }: { label?: string }) {
  return (
    <Card>
      <CardContent className="p-6 text-sm text-muted-foreground">{label}</CardContent>
    </Card>
  );
}

export function EmptyState({
  title,
  description,
  action
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <Card className="border-dashed">
      <CardContent className="flex flex-col items-center justify-center gap-3 p-8 text-center">
        <div>
          <p className="text-sm font-semibold">{title}</p>
          <p className="mt-1 max-w-md text-xs text-muted-foreground">{description}</p>
        </div>
        {action}
      </CardContent>
    </Card>
  );
}

export function AgentStatusBadge({ status }: { status: AgentConfigStatus }) {
  if (status === 'CONFIGURED') {
    return <Badge variant="success">CONFIGURED</Badge>;
  }
  if (status === 'DRAFT') {
    return <Badge variant="warning">DRAFT</Badge>;
  }
  return <Badge variant="destructive">DISABLED</Badge>;
}

export function AgentTierBadge({ tier }: { tier: AgentTier }) {
  if (tier === 'EXECUTIVE') {
    return <Badge variant="default">EXECUTIVE</Badge>;
  }
  if (tier === 'MANAGER') {
    return <Badge variant="secondary">MANAGER</Badge>;
  }
  return <Badge variant="outline">SPECIALIST</Badge>;
}

export function ProjectStatusBadge({ status }: { status: ProjectStatus }) {
  if (status === 'ACTIVE') return <Badge variant="success">ACTIVE</Badge>;
  if (status === 'COMPLETED') return <Badge variant="default">COMPLETED</Badge>;
  if (status === 'ON_HOLD' || status === 'DRAFT') return <Badge variant="warning">{status}</Badge>;
  return <Badge variant="secondary">{status}</Badge>;
}

export function TaskStatusBadge({ status }: { status: TaskStatus }) {
  if (status === 'DONE') return <Badge variant="success">DONE</Badge>;
  if (status === 'IN_PROGRESS' || status === 'IN_REVIEW') return <Badge variant="default">{status}</Badge>;
  if (status === 'BLOCKED') return <Badge variant="destructive">BLOCKED</Badge>;
  if (status === 'CANCELLED') return <Badge variant="secondary">CANCELLED</Badge>;
  return <Badge variant="outline">{status}</Badge>;
}

export function PriorityBadge({ priority }: { priority: ProjectPriority }) {
  if (priority === 'URGENT') return <Badge variant="destructive">URGENT</Badge>;
  if (priority === 'HIGH') return <Badge variant="warning">HIGH</Badge>;
  if (priority === 'NORMAL') return <Badge variant="secondary">NORMAL</Badge>;
  return <Badge variant="outline">LOW</Badge>;
}

export function PaginationControls({
  pagination,
  onPageChange
}: {
  pagination: PaginationMeta;
  onPageChange: (nextPage: number) => void;
}) {
  const totalPages = Math.max(1, pagination.totalPages);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4 text-xs text-muted-foreground">
      <span>
        Showing page <strong className="text-foreground">{pagination.page}</strong> of{' '}
        <strong className="text-foreground">{totalPages}</strong> ({pagination.totalElements} total)
      </span>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={pagination.page <= 1}
          onClick={() => onPageChange(pagination.page - 1)}
        >
          <ChevronLeft className="h-4 w-4" />
          Previous
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={pagination.page >= totalPages}
          onClick={() => onPageChange(pagination.page + 1)}
        >
          Next
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}

export function ModalDialog({
  open,
  title,
  description,
  onClose,
  children
}: {
  open: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;

    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const dialogEl = containerRef.current;
    const focusTimer = window.setTimeout(() => {
      const firstFocusable = dialogEl?.querySelector<HTMLElement>(
        'input:not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );
      firstFocusable?.focus();
    }, 0);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key === 'Tab' && dialogEl) {
        const focusables = Array.from(
          dialogEl.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKeyDown);
      previousFocusRef.current?.focus();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div aria-hidden="true" className="fixed inset-0 bg-black/50" onClick={onClose} />
      <Card className="relative z-10 max-h-[90vh] w-full max-w-xl overflow-y-auto shadow-xl">
        <CardHeader className="flex flex-row items-start justify-between gap-4 border-b border-border pb-3">
          <div>
            <CardTitle className="text-base">{title}</CardTitle>
            {description && <CardDescription className="mt-1">{description}</CardDescription>}
          </div>
          <Button type="button" variant="ghost" size="icon" onClick={onClose} aria-label="Close modal">
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
        </CardHeader>
        <CardContent className="pt-4">{children}</CardContent>
      </Card>
    </div>
  );
}
