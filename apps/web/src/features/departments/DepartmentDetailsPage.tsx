import type { AgentProfileDto, DepartmentDto } from '@ch/contracts';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from '@ch/ui';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Cpu } from 'lucide-react';
import { Link, useParams } from 'react-router';
import { apiFetch, apiFetchPaginated } from '../../shared/api-client.js';
import {
  AgentStatusBadge,
  AgentTierBadge,
  EmptyState,
  ErrorBanner,
  LoadingCard
} from '../../shared/components/StatePanels.js';

export function DepartmentDetailsPage() {
  const { id } = useParams<{ id: string }>();

  const departmentQuery = useQuery({
    queryKey: ['department', id],
    queryFn: () => apiFetch<DepartmentDto>(`/departments/${id}`),
    enabled: Boolean(id)
  });

  const agentsQuery = useQuery({
    queryKey: ['agents', 'by-department', id],
    queryFn: () => apiFetchPaginated<AgentProfileDto>(`/agents?departmentId=${id}&limit=100`),
    enabled: Boolean(id)
  });

  if (departmentQuery.isLoading) {
    return <LoadingCard label="Loading department details..." />;
  }

  if (departmentQuery.isError) {
    return <ErrorBanner error={departmentQuery.error} title="Department Load Error" />;
  }

  const dept = departmentQuery.data;
  if (!dept) return null;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link to="/departments">
            <Button type="button" variant="outline" size="sm">
              <ArrowLeft className="h-4 w-4" />
              Back
            </Button>
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-semibold tracking-tight">{dept.name}</h1>
              <Badge variant={dept.isActive ? 'success' : 'destructive'}>
                {dept.isActive ? 'Active' : 'Inactive'}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              Code: <code className="font-mono">{dept.code}</code> · Building Floor{' '}
              {dept.floorNumber} · Display Order {dept.displayOrder}
            </p>
          </div>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Department Charter & Metadata</CardTitle>
          <CardDescription>
            {dept.description || 'No description configured for this department.'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <pre className="overflow-x-auto rounded-md border border-border bg-muted/40 p-3 font-mono text-xs">
            {JSON.stringify(dept.config, null, 2)}
          </pre>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Cpu className="h-4 w-4" />
              Assigned AI Workforce Registry
            </CardTitle>
            <CardDescription>
              Registered AI employee configurations scoped to {dept.name}
            </CardDescription>
          </div>
          <Link to="/workforce">
            <Button type="button" variant="outline" size="sm">
              Open Workforce Registry
            </Button>
          </Link>
        </CardHeader>
        <CardContent>
          {agentsQuery.isLoading ? (
            <p className="text-xs text-muted-foreground">Loading assigned AI agents...</p>
          ) : agentsQuery.isError ? (
            <ErrorBanner error={agentsQuery.error} />
          ) : agentsQuery.data && agentsQuery.data.items.length > 0 ? (
            <div className="divide-y divide-border">
              {agentsQuery.data.items.map((agent) => (
                <div
                  key={agent.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3"
                >
                  <div>
                    <Link
                      to={`/workforce/${agent.id}`}
                      className="text-sm font-medium hover:underline"
                    >
                      {agent.name}
                    </Link>
                    <p className="text-xs text-muted-foreground">
                      <span className="font-mono">{agent.code}</span> · {agent.jobTitle} · v
                      {agent.currentVersion}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <AgentTierBadge tier={agent.agentTier} />
                    <AgentStatusBadge status={agent.configStatus} />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              title="No AI agents assigned yet"
              description="No AI employee configuration profiles are currently assigned to this department."
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
