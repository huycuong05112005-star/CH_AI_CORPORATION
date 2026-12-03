import type { SystemHealthResponse } from '@ch/contracts';
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from '@ch/ui';
import { useQuery } from '@tanstack/react-query';
import { Database, HardDrive, RefreshCw, Server } from 'lucide-react';
import { motion } from 'motion/react';
import { apiFetch } from '../../shared/api-client.js';

function statusBadgeVariant(status: 'up' | 'down' | 'degraded' | 'ok' | 'error') {
  if (status === 'up' || status === 'ok') return 'success' as const;
  if (status === 'degraded') return 'warning' as const;
  return 'destructive' as const;
}

export function SystemStatusPage() {
  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ['system-health'],
    queryFn: () => apiFetch<SystemHealthResponse>('/health')
  });

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18 }}
      className="mx-auto max-w-5xl space-y-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">System Status</h1>
          <p className="text-sm text-muted-foreground">
            Real-time infrastructure telemetry from NestJS NodeAdapter & PostgreSQL 18.
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void refetch()}
          disabled={isFetching}
        >
          <RefreshCw className={`h-4 w-4 ${isFetching ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      </div>

      {isLoading && (
        <Card>
          <CardContent className="p-6 text-sm text-muted-foreground">
            Checking backend health endpoints...
          </CardContent>
        </Card>
      )}

      {isError && (
        <Card className="border-rose-500/40">
          <CardHeader>
            <CardTitle className="text-rose-600 dark:text-rose-400">
              Backend Connection Unavailable
            </CardTitle>
            <CardDescription>
              {error instanceof Error ? error.message : 'Unable to reach /api/v1/health'}
            </CardDescription>
          </CardHeader>
        </Card>
      )}

      {data && (
        <>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0">
              <div>
                <CardTitle>{data.appName}</CardTitle>
                <CardDescription>
                  Environment: {data.environment} · Uptime: {data.uptimeSeconds}s
                </CardDescription>
              </div>
              <Badge variant={statusBadgeVariant(data.status)} className="uppercase">
                {data.status}
              </Badge>
            </CardHeader>
          </Card>

          <div className="grid gap-4 md:grid-cols-3">
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle className="flex items-center gap-2 text-sm">
                    <Database className="h-4 w-4" />
                    PostgreSQL 18
                  </CardTitle>
                  <Badge variant={statusBadgeVariant(data.dependencies.postgres.status)}>
                    {data.dependencies.postgres.status}
                  </Badge>
                </div>
                <CardDescription>
                  pgvector:{' '}
                  {data.dependencies.postgres.pgvectorEnabled ? 'enabled' : 'not enabled'}
                </CardDescription>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                {data.dependencies.postgres.latencyMs !== undefined && (
                  <p>Latency: {data.dependencies.postgres.latencyMs} ms</p>
                )}
                {data.dependencies.postgres.detail && (
                  <p className="mt-1 text-rose-500">{data.dependencies.postgres.detail}</p>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle className="flex items-center gap-2 text-sm">
                    <Server className="h-4 w-4" />
                    Valkey 9
                  </CardTitle>
                  <Badge variant={statusBadgeVariant(data.dependencies.valkey.status)}>
                    {data.dependencies.valkey.status}
                  </Badge>
                </div>
                <CardDescription>Ephemeral cache & pub/sub</CardDescription>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                {data.dependencies.valkey.latencyMs !== undefined && (
                  <p>Latency: {data.dependencies.valkey.latencyMs} ms</p>
                )}
                {data.dependencies.valkey.detail && (
                  <p className="mt-1 text-amber-600 dark:text-amber-400">
                    {data.dependencies.valkey.detail}
                  </p>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle className="flex items-center gap-2 text-sm">
                    <HardDrive className="h-4 w-4" />
                    Object Storage
                  </CardTitle>
                  <Badge variant={statusBadgeVariant(data.dependencies.storage.status)}>
                    {data.dependencies.storage.status}
                  </Badge>
                </div>
                <CardDescription>
                  Driver: {data.dependencies.storage.driver.toUpperCase()}
                </CardDescription>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                <p>{data.dependencies.storage.detail ?? 'Adapter ready'}</p>
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </motion.div>
  );
}
