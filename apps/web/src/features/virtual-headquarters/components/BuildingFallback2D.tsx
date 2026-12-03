import type { HeadquartersOverviewDto } from '@ch/contracts';
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, cn } from '@ch/ui';
import { ArrowRight, Building2, Cpu, Lock, Server, Users } from 'lucide-react';
import { getDepartmentAccentColor, getOperationalStatusMeta } from '../utils/floorColors.js';

export function BuildingFallback2D({
  overview,
  selectedFloorNumber,
  selectedDepartmentId,
  fallbackReason,
  onSelectFloor,
  onSelectDepartment,
  onOpenDepartmentWorkspace
}: {
  overview: HeadquartersOverviewDto;
  selectedFloorNumber: number | null;
  selectedDepartmentId: string | null;
  fallbackReason: string | null;
  onSelectFloor: (floorNumber: number) => void;
  onSelectDepartment: (departmentId: string, floorNumber: number) => void;
  onOpenDepartmentWorkspace: (departmentId: string) => void;
}) {
  return (
    <Card className="border-border" data-testid="hq-2d-fallback">
      <CardHeader className="border-b border-border pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Building2 className="h-4 w-4 text-primary" aria-hidden="true" />
              Interactive 2D Architectural Headquarters
            </CardTitle>
            <CardDescription>
              {fallbackReason ??
                'Accessible floor-by-floor corporate cross-section bound directly to PostgreSQL.'}
            </CardDescription>
          </div>
          <Badge variant="secondary">2D Interactive View</Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-2.5 p-4">
        {overview.floors.map((floor) => {
          const isFloorSelected = selectedFloorNumber === floor.floorNumber;

          if (floor.kind === 'EXECUTIVE') {
            return (
              <div
                key={floor.floorNumber}
                className={cn(
                  'rounded-lg border p-3 transition-colors',
                  isFloorSelected
                    ? 'border-primary bg-primary/10'
                    : 'border-border bg-muted/20'
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectFloor(floor.floorNumber)}
                    className="flex items-center gap-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Badge variant="default" className="font-mono">
                      F10
                    </Badge>
                    <span className="text-sm font-semibold">{floor.title}</span>
                  </button>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span>{overview.executiveZone.humanExecutives.length} Human Execs</span>
                    <span>·</span>
                    <span>
                      {overview.executiveZone.executiveAgents.length} Executive AI Blueprints
                    </span>
                  </div>
                </div>
              </div>
            );
          }

          if (floor.kind === 'RESERVED') {
            return (
              <div
                key={floor.floorNumber}
                className={cn(
                  'rounded-lg border border-dashed p-3 transition-colors',
                  isFloorSelected
                    ? 'border-primary bg-primary/5'
                    : 'border-border bg-muted/10'
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectFloor(floor.floorNumber)}
                    className="flex items-center gap-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Badge variant="outline" className="font-mono">
                      {floor.floorLabel}
                    </Badge>
                    <Lock className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                    <span className="text-sm font-medium text-muted-foreground">
                      {floor.title}
                    </span>
                  </button>
                  <span className="text-xs text-muted-foreground">
                    Available expansion floor · No active department
                  </span>
                </div>
              </div>
            );
          }

          if (floor.kind === 'INFRASTRUCTURE') {
            const infra = overview.infrastructure;
            return (
              <div
                key={floor.floorNumber}
                className={cn(
                  'rounded-lg border p-3 transition-colors',
                  isFloorSelected
                    ? 'border-primary bg-primary/10'
                    : 'border-border bg-slate-900/5 dark:bg-slate-900/60'
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectFloor(floor.floorNumber)}
                    className="flex items-center gap-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Badge variant="secondary" className="font-mono">
                      B1
                    </Badge>
                    <Server className="h-4 w-4 text-primary" aria-hidden="true" />
                    <span className="text-sm font-semibold">{floor.title}</span>
                  </button>
                  {infra.authorized ? (
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <Badge variant={infra.apiStatus === 'up' ? 'success' : 'warning'}>
                        API: {infra.apiStatus}
                      </Badge>
                      <Badge
                        variant={infra.postgres?.status === 'up' ? 'success' : 'destructive'}
                      >
                        PostgreSQL 18: {infra.postgres?.status}
                      </Badge>
                      <Badge variant={infra.valkey?.status === 'up' ? 'success' : 'warning'}>
                        Valkey 9: {infra.valkey?.status}
                      </Badge>
                      <Badge variant={infra.storage?.status === 'up' ? 'success' : 'destructive'}>
                        Storage: {infra.storage?.status}
                      </Badge>
                    </div>
                  ) : (
                    <span className="text-xs text-muted-foreground">
                      Telemetry restricted to Organization Admin
                    </span>
                  )}
                </div>
              </div>
            );
          }

          return (
            <div
              key={floor.floorNumber}
              className={cn(
                'rounded-lg border p-3 transition-colors',
                isFloorSelected ? 'border-primary bg-primary/5' : 'border-border bg-card'
              )}
            >
              <div className="grid gap-3 md:grid-cols-1">
                {floor.departments.map((dept) => {
                  const isDeptSelected = selectedDepartmentId === dept.departmentId;
                  const meta = getOperationalStatusMeta(dept.operationalStatus);
                  const accent = getDepartmentAccentColor(
                    dept.departmentCode,
                    dept.floorNumber
                  );

                  return (
                    <div
                      key={dept.departmentId}
                      style={{ borderLeftColor: accent, borderLeftWidth: '4px' }}
                      className={cn(
                        'flex flex-wrap items-center justify-between gap-3 rounded-md border p-3 transition-colors',
                        isDeptSelected
                          ? 'border-primary bg-primary/10'
                          : 'border-border bg-background/60'
                      )}
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="outline" className="font-mono text-xs">
                            {floor.floorLabel}
                          </Badge>
                          <button
                            type="button"
                            onClick={() =>
                              onSelectDepartment(dept.departmentId, floor.floorNumber)
                            }
                            className="text-left text-sm font-semibold underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            {dept.departmentName}
                          </button>
                          <span className="font-mono text-[11px] text-muted-foreground">
                            {dept.departmentCode}
                          </span>
                          <Badge
                            variant={
                              meta.status === 'ATTENTION_REQUIRED'
                                ? 'destructive'
                                : meta.status === 'ACTIVE_WORK'
                                  ? 'default'
                                  : meta.status === 'OPEN_WORK'
                                    ? 'warning'
                                    : 'secondary'
                            }
                          >
                            {meta.shortLabel}
                          </Badge>
                        </div>

                        <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                          <span>
                            Projects: <strong className="text-foreground">{dept.projectCount}</strong>{' '}
                            ({dept.activeProjectCount} active)
                          </span>
                          <span>
                            Tasks: <strong className="text-foreground">{dept.openTasks}</strong> open /{' '}
                            {dept.completedTasks} done
                            {dept.overdueTasks > 0 && (
                              <span className="ml-1 font-semibold text-rose-700 dark:text-rose-400">
                                ({dept.overdueTasks} overdue)
                              </span>
                            )}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Users className="h-3 w-3" aria-hidden="true" />
                            {dept.humanMemberCount} human
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Cpu className="h-3 w-3" aria-hidden="true" />
                            {dept.configuredWorkforceCount}/{dept.totalWorkforceCount} AI configured
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant={isDeptSelected ? 'default' : 'outline'}
                          onClick={() =>
                            onSelectDepartment(dept.departmentId, floor.floorNumber)
                          }
                        >
                          Inspect
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => onOpenDepartmentWorkspace(dept.departmentId)}
                        >
                          Workspace
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
