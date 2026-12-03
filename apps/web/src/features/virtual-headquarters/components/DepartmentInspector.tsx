import type { HeadquartersFloorDto, HeadquartersOverviewDto } from '@ch/contracts';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from '@ch/ui';
import {
  ArrowRight,
  Building2,
  Cpu,
  Lock,
  Server,
  Users,
  X
} from 'lucide-react';
import { useEffect, useRef } from 'react';
import {
  AgentStatusBadge,
  ErrorBanner,
  LoadingCard
} from '../../../shared/components/StatePanels.js';
import { useHeadquartersDepartmentSummaryQuery } from '../api/headquarters.queries.js';
import {
  EXECUTIVE_FLOOR_NUMBER,
  INFRASTRUCTURE_BASEMENT_FLOOR_NUMBER
} from '../utils/floorConstants.js';
import { getOperationalStatusMeta } from '../utils/floorColors.js';

export function DepartmentInspector({
  overview,
  selectedFloor,
  selectedDepartmentId,
  onClose,
  onOpenDepartmentWorkspace
}: {
  overview: HeadquartersOverviewDto;
  selectedFloor: HeadquartersFloorDto | undefined;
  selectedDepartmentId: string | null;
  onClose: () => void;
  onOpenDepartmentWorkspace: (departmentId: string) => void;
}) {
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const deptQuery = useHeadquartersDepartmentSummaryQuery(
    selectedDepartmentId,
    Boolean(selectedDepartmentId)
  );

  const isVisible = Boolean(selectedDepartmentId || selectedFloor);

  useEffect(() => {
    if (!isVisible) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isVisible, onClose]);

  if (!isVisible) {
    return null;
  }

  // Case 1: Department selected -> rich backend summary + "Open Department Workspace" CTA
  if (selectedDepartmentId) {
    const data = deptQuery.data;
    const summary = data?.summary;
    const statusMeta = summary ? getOperationalStatusMeta(summary.operationalStatus) : null;

    return (
      <Card
        role="region"
        aria-label="Department Inspector"
        className="flex h-full flex-col border-primary/40 shadow-md"
      >
        <CardHeader className="flex flex-row items-start justify-between gap-3 border-b border-border pb-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              {summary && (
                <Badge variant="outline" className="font-mono text-xs">
                  F{summary.floorNumber} · {summary.departmentCode}
                </Badge>
              )}
              {statusMeta && (
                <Badge
                  variant={
                    statusMeta.status === 'ATTENTION_REQUIRED'
                      ? 'destructive'
                      : statusMeta.status === 'ACTIVE_WORK'
                        ? 'default'
                        : statusMeta.status === 'OPEN_WORK'
                          ? 'warning'
                          : 'secondary'
                  }
                >
                  {statusMeta.shortLabel}
                </Badge>
              )}
            </div>
            <CardTitle className="mt-1.5 text-base">
              {summary?.departmentName ?? 'Department Inspector'}
            </CardTitle>
            {summary?.managerName && (
              <CardDescription>Manager: {summary.managerName}</CardDescription>
            )}
          </div>
          <Button
            ref={closeBtnRef}
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Close inspector"
            onClick={onClose}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
        </CardHeader>

        <CardContent className="flex-1 space-y-4 overflow-y-auto p-4 text-xs">
          {deptQuery.isLoading ? (
            <LoadingCard label="Loading department summary..." />
          ) : deptQuery.isError ? (
            <ErrorBanner error={deptQuery.error} title="Department Inspector Error" />
          ) : (
            data &&
            summary && (
              <>
                {summary.description && (
                  <p className="text-muted-foreground">{summary.description}</p>
                )}

                <Button
                  type="button"
                  className="w-full"
                  onClick={() => onOpenDepartmentWorkspace(summary.departmentId)}
                >
                  Open Department Workspace
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>

                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-md border border-border p-2">
                    <span className="text-muted-foreground">Projects</span>
                    <p className="text-sm font-bold">
                      {summary.projectCount}{' '}
                      <span className="text-[11px] font-normal text-muted-foreground">
                        ({summary.activeProjectCount} active)
                      </span>
                    </p>
                  </div>
                  <div className="rounded-md border border-border p-2">
                    <span className="text-muted-foreground">Open Tasks</span>
                    <p className="text-sm font-bold">
                      {summary.openTasks}{' '}
                      <span className="text-[11px] font-normal text-muted-foreground">
                        ({summary.inProgressTasks} in progress)
                      </span>
                    </p>
                  </div>
                  <div className="rounded-md border border-border p-2">
                    <span className="text-muted-foreground">Overdue / Blocked</span>
                    <p className="text-sm font-bold text-rose-700 dark:text-rose-400">
                      {summary.overdueTasks} / {summary.blockedTasks}
                    </p>
                  </div>
                  <div className="rounded-md border border-border p-2">
                    <span className="text-muted-foreground">Completed</span>
                    <p className="text-sm font-bold">{summary.completedTasks}</p>
                  </div>
                </div>

                {/* Human Members */}
                <div className="space-y-1.5">
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold">
                    <Users className="h-3.5 w-3.5" aria-hidden="true" />
                    Human Members ({data.humanMembers.length})
                  </h3>
                  {data.humanMembers.length === 0 ? (
                    <p className="text-muted-foreground">No direct department members assigned.</p>
                  ) : (
                    <div className="space-y-1">
                      {data.humanMembers.slice(0, 5).map((m) => (
                        <div
                          key={m.id}
                          className="flex items-center justify-between rounded border border-border px-2 py-1"
                        >
                          <span className="truncate font-medium">{m.fullName}</span>
                          <Badge variant="outline" className="text-[10px]">
                            {m.memberRole}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* AI Workforce Registry (Honest Config States ONLY) */}
                <div className="space-y-1.5">
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold">
                    <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
                    AI Workforce Registry ({summary.configuredWorkforceCount}/
                    {summary.totalWorkforceCount} configured)
                  </h3>
                  {data.workforceAgents.length === 0 ? (
                    <p className="text-muted-foreground">No AI blueprints registered yet.</p>
                  ) : (
                    <div className="space-y-1">
                      {data.workforceAgents.map((agent) => (
                        <div
                          key={agent.id}
                          className="flex items-center justify-between gap-2 rounded border border-border px-2 py-1.5"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-medium">{agent.name}</p>
                            <p className="truncate font-mono text-[10px] text-muted-foreground">
                              {agent.code} · {agent.agentTier}
                            </p>
                          </div>
                          <AgentStatusBadge status={agent.configStatus} />
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Recent Activity */}
                <div className="space-y-1.5">
                  <h3 className="text-xs font-semibold">Recent Activity</h3>
                  {data.recentActivities.length === 0 ? (
                    <p className="text-muted-foreground">No recorded activity yet.</p>
                  ) : (
                    <div className="space-y-1">
                      {data.recentActivities.slice(0, 5).map((act) => (
                        <div key={act.id} className="rounded border border-border px-2 py-1">
                          <p className="font-medium">{act.summary}</p>
                          <p className="text-[10px] text-muted-foreground">
                            {new Date(act.createdAt).toLocaleString()}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )
          )}
        </CardContent>
      </Card>
    );
  }

  // Case 2: Floor 10 Executive Zone
  if (selectedFloor?.floorNumber === EXECUTIVE_FLOOR_NUMBER) {
    const exec = overview.executiveZone;
    return (
      <Card role="region" aria-label="Executive Floor Inspector" className="flex h-full flex-col">
        <CardHeader className="flex flex-row items-start justify-between gap-2 border-b border-border pb-3">
          <div>
            <Badge variant="default" className="font-mono text-xs">
              F10 · EXECUTIVE
            </Badge>
            <CardTitle className="mt-1.5 flex items-center gap-1.5 text-base">
              <Building2 className="h-4 w-4 text-primary" aria-hidden="true" />
              {exec.title}
            </CardTitle>
            <CardDescription>{exec.description}</CardDescription>
          </div>
          <Button
            ref={closeBtnRef}
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Close inspector"
            onClick={onClose}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
        </CardHeader>
        <CardContent className="space-y-4 overflow-y-auto p-4 text-xs">
          <div className="space-y-1.5">
            <h3 className="font-semibold">Human Executive Governance</h3>
            {exec.humanExecutives.map((h) => (
              <div
                key={h.userId}
                className="flex items-center justify-between rounded border border-border px-2.5 py-1.5"
              >
                <span className="font-medium">{h.fullName}</span>
                <Badge variant="secondary">{h.roleCodes.join(', ')}</Badge>
              </div>
            ))}
          </div>
          <div className="space-y-1.5">
            <h3 className="font-semibold">
              AI Executive Blueprints ({exec.executiveAgents.length} · {exec.supervisorAgentsCount}{' '}
              dept supervisors configured)
            </h3>
            {exec.executiveAgents.map((agent) => (
              <div
                key={agent.id}
                className="flex items-center justify-between rounded border border-border px-2.5 py-1.5"
              >
                <div>
                  <p className="font-medium">{agent.name}</p>
                  <p className="font-mono text-[10px] text-muted-foreground">
                    {agent.code} · {agent.jobTitle}
                  </p>
                </div>
                <AgentStatusBadge status={agent.configStatus} />
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    );
  }

  // Case 3: Basement B1 Infrastructure
  if (selectedFloor?.floorNumber === INFRASTRUCTURE_BASEMENT_FLOOR_NUMBER) {
    const infra = overview.infrastructure;
    return (
      <Card role="region" aria-label="Infrastructure Basement Inspector" className="flex h-full flex-col">
        <CardHeader className="flex flex-row items-start justify-between gap-2 border-b border-border pb-3">
          <div>
            <Badge variant="secondary" className="font-mono text-xs">
              B1 · INFRASTRUCTURE
            </Badge>
            <CardTitle className="mt-1.5 flex items-center gap-1.5 text-base">
              <Server className="h-4 w-4 text-primary" aria-hidden="true" />
              {infra.title}
            </CardTitle>
          </div>
          <Button
            ref={closeBtnRef}
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Close inspector"
            onClick={onClose}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
        </CardHeader>
        <CardContent className="space-y-3 p-4 text-xs">
          {!infra.authorized ? (
            <div className="rounded-md border border-border bg-muted/40 p-3 text-muted-foreground">
              Detailed infrastructure telemetry is restricted to Company Owner and Organization
              Administrators.
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between rounded border border-border p-2">
                <span>Application API</span>
                <Badge variant={infra.apiStatus === 'up' ? 'success' : 'warning'}>
                  {infra.apiStatus} ({infra.uptimeSeconds ?? 0}s up)
                </Badge>
              </div>
              <div className="flex items-center justify-between rounded border border-border p-2">
                <span>PostgreSQL 18 + pgvector</span>
                <Badge variant={infra.postgres?.status === 'up' ? 'success' : 'destructive'}>
                  {infra.postgres?.status} · pgvector{' '}
                  {infra.postgres?.pgvectorEnabled ? 'enabled' : 'disabled'}
                </Badge>
              </div>
              <div className="flex items-center justify-between rounded border border-border p-2">
                <span>Valkey 9</span>
                <Badge variant={infra.valkey?.status === 'up' ? 'success' : 'warning'}>
                  {infra.valkey?.status} ({infra.valkey?.latencyMs ?? 0} ms)
                </Badge>
              </div>
              <div className="flex items-center justify-between rounded border border-border p-2">
                <span>Object Storage</span>
                <Badge variant={infra.storage?.status === 'up' ? 'success' : 'destructive'}>
                  {infra.storage?.status}
                </Badge>
              </div>
              <p className="text-[11px] text-muted-foreground">{infra.futurePhasesNote}</p>
            </div>
          )}
        </CardContent>
      </Card>
    );
  }

  // Case 4: Reserved Floor 9 or unassigned floor
  return (
    <Card role="region" aria-label="Floor Inspector" className="flex h-full flex-col">
      <CardHeader className="flex flex-row items-start justify-between gap-2 border-b border-border pb-3">
        <div>
          <Badge variant="outline" className="font-mono text-xs">
            {selectedFloor?.floorLabel}
          </Badge>
          <CardTitle className="mt-1.5 flex items-center gap-1.5 text-base">
            <Lock className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            {selectedFloor?.title}
          </CardTitle>
        </div>
        <Button
          ref={closeBtnRef}
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Close inspector"
          onClick={onClose}
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </Button>
      </CardHeader>
      <CardContent className="p-4 text-xs text-muted-foreground">
        {selectedFloor?.subtitle}
      </CardContent>
    </Card>
  );
}
