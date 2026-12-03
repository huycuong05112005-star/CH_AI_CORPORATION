import type { AuditLogDto } from '@ch/contracts';
import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input
} from '@ch/ui';
import { useQuery } from '@tanstack/react-query';
import { Search, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { apiFetchPaginated } from '../../shared/api-client.js';
import {
  EmptyState,
  ErrorBanner,
  LoadingCard,
  PaginationControls
} from '../../shared/components/StatePanels.js';

export function AuditLogsPage() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [resourceType, setResourceType] = useState('');
  const [actionFilter, setActionFilter] = useState('');

  const qs = new URLSearchParams({ page: String(page), limit: '15' });
  if (search.trim()) qs.set('q', search.trim());
  if (resourceType.trim()) qs.set('resourceType', resourceType.trim());
  if (actionFilter.trim()) qs.set('action', actionFilter.trim());

  const auditQuery = useQuery({
    queryKey: ['audit-logs', page, search, resourceType, actionFilter],
    queryFn: () => apiFetchPaginated<AuditLogDto>(`/audit-logs?${qs.toString()}`)
  });

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Security & Audit Logs</h1>
        <p className="text-sm text-muted-foreground">
          Append-only corporate audit trail with correlation IDs and automated secret
          redaction.
        </p>
      </div>

      <Card>
        <CardContent className="grid gap-3 p-4 md:grid-cols-3">
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              aria-label="Search audit logs"
              placeholder="Search action or resource..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="pl-8"
            />
          </div>
          <Input
            aria-label="Filter by resource type"
            placeholder="Resource type (e.g. department, ai_agent)"
            value={resourceType}
            onChange={(e) => {
              setResourceType(e.target.value);
              setPage(1);
            }}
          />
          <Input
            aria-label="Filter by exact action"
            placeholder="Exact action (e.g. auth.login)"
            value={actionFilter}
            onChange={(e) => {
              setActionFilter(e.target.value);
              setPage(1);
            }}
          />
        </CardContent>
      </Card>

      {auditQuery.isError ? (
        <ErrorBanner error={auditQuery.error} title="Audit Log Access Denied or Failed" />
      ) : auditQuery.isLoading ? (
        <LoadingCard label="Querying immutable audit trail..." />
      ) : auditQuery.data && auditQuery.data.items.length === 0 ? (
        <EmptyState
          title="No audit events match your filters"
          description="Clear search filters to inspect recent corporate security and configuration events."
        />
      ) : (
        auditQuery.data && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <ShieldCheck className="h-4 w-4" />
                Audit Event Stream
              </CardTitle>
              <CardDescription>
                {auditQuery.data.pagination.totalElements} immutable events stored in
                PostgreSQL 18.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-3">
                {auditQuery.data.items.map((log) => (
                  <div
                    key={log.id}
                    className="rounded-md border border-border p-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="secondary" className="font-mono">
                          {log.action}
                        </Badge>
                        <Badge variant="outline" className="font-mono">
                          {log.resourceType}
                        </Badge>
                        {log.resourceId && (
                          <span className="font-mono text-muted-foreground">
                            {log.resourceId}
                          </span>
                        )}
                      </div>
                      <span className="text-muted-foreground">
                        {new Date(log.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <p className="mt-1.5 text-muted-foreground">
                      Actor: <strong className="text-foreground">{log.actorEmail ?? 'system'}</strong>{' '}
                      · Correlation: <code className="font-mono">{log.correlationId}</code>
                    </p>
                    {Object.keys(log.metadata).length > 0 && (
                      <pre className="mt-2 overflow-x-auto rounded bg-muted/40 p-2 font-mono text-[11px]">
                        {JSON.stringify(log.metadata, null, 2)}
                      </pre>
                    )}
                  </div>
                ))}
              </div>

              <PaginationControls
                pagination={auditQuery.data.pagination}
                onPageChange={setPage}
              />
            </CardContent>
          </Card>
        )
      )}
    </div>
  );
}
