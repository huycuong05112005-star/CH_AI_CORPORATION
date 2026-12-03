import type {
  AgentProfileDto,
  AuditLogDto,
  DepartmentDto,
  OrganizationDto
} from '@ch/contracts';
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
import {
  Building,
  Cpu,
  Layers,
  ShieldCheck,
  Sparkles
} from 'lucide-react';
import { Link } from 'react-router';
import { apiFetch, apiFetchPaginated } from '../../shared/api-client.js';
import { useAuthStore } from '../../shared/auth-store.js';
import {
  ErrorBanner,
  LoadingCard
} from '../../shared/components/StatePanels.js';

export function ExecutiveDashboardPage() {
  const user = useAuthStore((s) => s.user);
  const canReadOrg = user?.permissions.includes('organization:read') ?? false;
  const canReadDepts = user?.permissions.includes('departments:read') ?? false;
  const canReadWorkforce = user?.permissions.includes('workforce:read') ?? false;
  const canReadAudit = user?.permissions.includes('audit:read') ?? false;

  const orgQuery = useQuery({
    queryKey: ['organization'],
    queryFn: () => apiFetch<OrganizationDto>('/organization'),
    enabled: canReadOrg
  });

  const departmentsQuery = useQuery({
    queryKey: ['departments', 'dashboard'],
    queryFn: () => apiFetch<DepartmentDto[]>('/departments'),
    enabled: canReadDepts
  });

  const agentsSummaryQuery = useQuery({
    queryKey: ['agents', 'dashboard-summary'],
    queryFn: () => apiFetchPaginated<AgentProfileDto>('/agents?limit=100'),
    enabled: canReadWorkforce
  });

  const auditQuery = useQuery({
    queryKey: ['audit-logs', 'dashboard-recent'],
    queryFn: () => apiFetchPaginated<AuditLogDto>('/audit-logs?limit=5'),
    enabled: canReadAudit
  });

  const activeDepartments =
    departmentsQuery.data?.filter((dept) => dept.isActive) ?? [];
  const configuredAgentsCount =
    agentsSummaryQuery.data?.items.filter((a) => a.configStatus === 'CONFIGURED').length ?? 0;
  const totalAgentsCount =
    agentsSummaryQuery.data?.pagination.totalElements ?? 0;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Executive Overview</h1>
          <p className="text-sm text-muted-foreground">
            Live corporate structure, registered AI workforce inventory, and security audit
            telemetry from PostgreSQL 18.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {user?.roles.map((role) => (
            <Badge key={role} variant="secondary">
              {role}
            </Badge>
          ))}
        </div>
      </div>

      {orgQuery.isError && <ErrorBanner error={orgQuery.error} title="Organization Load Error" />}

      {orgQuery.isLoading ? (
        <LoadingCard label="Loading organization profile..." />
      ) : (
        orgQuery.data && (
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <Building className="h-5 w-5" />
                </div>
                <div>
                  <CardTitle className="text-lg">{orgQuery.data.name}</CardTitle>
                  <CardDescription>
                    Code: {orgQuery.data.code} · Locale: {orgQuery.data.locale} · Timezone:{' '}
                    {orgQuery.data.timezone}
                  </CardDescription>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant={orgQuery.data.status === 'ACTIVE' ? 'success' : 'secondary'}>
                  {orgQuery.data.status}
                </Badge>
                <Link to="/organization">
                  <Button type="button" variant="outline" size="sm">
                    Manage Organization
                  </Button>
                </Link>
              </div>
            </CardHeader>
          </Card>
        )
      )}

      {/* Real KPI Cards */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between">
              <span>Corporate Departments</span>
              <Layers className="h-4 w-4 text-muted-foreground" />
            </CardDescription>
            <CardTitle className="text-2xl">
              {canReadDepts
                ? `${activeDepartments.length} Active`
                : 'Restricted'}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {departmentsQuery.data
              ? `${departmentsQuery.data.length} total departments seeded/configured across HQ floors.`
              : 'Requires departments:read permission.'}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between">
              <span>AI Workforce Registry</span>
              <Cpu className="h-4 w-4 text-muted-foreground" />
            </CardDescription>
            <CardTitle className="text-2xl">
              {canReadWorkforce ? `${totalAgentsCount} Registered` : 'Restricted'}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {canReadWorkforce
              ? `${configuredAgentsCount} CONFIGURED · Configuration registry only (no simulated execution).`
              : 'Requires workforce:read permission.'}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between">
              <span>Immutable Audit Events</span>
              <ShieldCheck className="h-4 w-4 text-muted-foreground" />
            </CardDescription>
            <CardTitle className="text-2xl">
              {canReadAudit
                ? `${auditQuery.data?.pagination.totalElements ?? 0} Recorded`
                : 'Restricted'}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {canReadAudit
              ? 'All mutations and security events recorded with redacted metadata.'
              : 'Audit trail access restricted to Owner / Organization Admin.'}
          </CardContent>
        </Card>
      </div>

      {/* Department Floor Directory + Honest Phase 1.3 Notice */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-base">Department Floor Directory</CardTitle>
              <CardDescription>Live department records from PostgreSQL</CardDescription>
            </div>
            <Link to="/departments">
              <Button type="button" variant="outline" size="sm">
                View All
              </Button>
            </Link>
          </CardHeader>
          <CardContent>
            {departmentsQuery.isError ? (
              <ErrorBanner error={departmentsQuery.error} />
            ) : departmentsQuery.data && departmentsQuery.data.length > 0 ? (
              <div className="divide-y divide-border">
                {departmentsQuery.data.map((dept) => (
                  <div
                    key={dept.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"
                  >
                    <div className="flex items-center gap-3">
                      <Badge variant="outline" className="font-mono text-xs">
                        F{dept.floorNumber}
                      </Badge>
                      <div>
                        <Link
                          to={`/departments/${dept.id}`}
                          className="font-medium hover:underline"
                        >
                          {dept.name}
                        </Link>
                        <p className="text-xs text-muted-foreground">{dept.code}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant="secondary">
                        {dept.agentCount ?? 0} agents
                      </Badge>
                      <Badge variant={dept.isActive ? 'success' : 'destructive'}>
                        {dept.isActive ? 'Active' : 'Inactive'}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                {canReadDepts ? 'No departments loaded.' : 'Department view restricted.'}
              </p>
            )}
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card className="border-dashed">
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="text-base">Execution Telemetry</CardTitle>
                <Badge variant="outline">Phase 1.3+</Badge>
              </div>
              <CardDescription>
                Task pipelines, AI agent runtime runs, and cost/token charts are intentionally
                omitted until Temporal & AI runtime integration ships in Phase 1.3–1.6.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex items-center gap-2 text-xs text-muted-foreground">
              <Sparkles className="h-4 w-4 shrink-0" />
              <span>Zero synthetic task or runtime metrics displayed.</span>
            </CardContent>
          </Card>

          {canReadAudit && (
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-base">Recent Audit Activity</CardTitle>
                <Link to="/audit" className="text-xs text-primary hover:underline">
                  Full Log
                </Link>
              </CardHeader>
              <CardContent className="space-y-2">
                {auditQuery.data?.items.map((entry) => (
                  <div
                    key={entry.id}
                    className="rounded-md border border-border px-2.5 py-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-medium">{entry.action}</span>
                      <span className="text-[11px] text-muted-foreground">
                        {new Date(entry.createdAt).toLocaleTimeString()}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-muted-foreground">
                      {entry.resourceType} · {entry.actorEmail ?? 'system'}
                    </p>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
