import type {
  DashboardOverviewDto,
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
  AlertTriangle,
  Bell,
  Briefcase,
  Building,
  CheckCircle2,
  ListChecks,
  Plus
} from 'lucide-react';
import { Link } from 'react-router';
import { apiFetch } from '../../shared/api-client.js';
import { useAuthStore } from '../../shared/auth-store.js';
import {
  EmptyState,
  ErrorBanner,
  LoadingCard,
  PriorityBadge,
  ProjectStatusBadge,
  TaskStatusBadge
} from '../../shared/components/StatePanels.js';

export function ExecutiveDashboardPage() {
  const user = useAuthStore((s) => s.user);
  const canCreateProject = useAuthStore((s) => s.hasPermission('projects:create'));

  const orgQuery = useQuery({
    queryKey: ['organization'],
    queryFn: () => apiFetch<OrganizationDto>('/organization'),
    enabled: user?.permissions.includes('organization:read') ?? false
  });

  const dashboardQuery = useQuery({
    queryKey: ['dashboard-overview'],
    queryFn: () => apiFetch<DashboardOverviewDto>('/dashboard/overview'),
    enabled: user?.permissions.includes('organization:read') ?? false
  });

  if (dashboardQuery.isLoading) {
    return <LoadingCard label="Loading live corporate operations overview..." />;
  }

  if (dashboardQuery.isError) {
    return <ErrorBanner error={dashboardQuery.error} title="Dashboard Load Error" />;
  }

  const data = dashboardQuery.data;
  if (!data) return null;

  const { projectSummary, taskSummary } = data;
  const totalProjects = projectSummary.totalProjects;
  const totalTasks = taskSummary.totalTasks;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Executive Dashboard</h1>
          <p className="text-sm text-muted-foreground">
            Live project, task, department workload, and activity metrics computed directly from
            PostgreSQL 18.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {user?.roles.map((role) => (
            <Badge key={role} variant="secondary">
              {role}
            </Badge>
          ))}
          {canCreateProject && (
            <Link to="/projects/new">
              <Button type="button" size="sm">
                <Plus className="h-4 w-4" />
                New Project
              </Button>
            </Link>
          )}
        </div>
      </div>

      {/* Organization Header */}
      {orgQuery.data && (
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-4 py-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Building className="h-5 w-5" />
              </div>
              <div>
                <CardTitle className="text-base">{orgQuery.data.name}</CardTitle>
                <CardDescription>
                  Code: {orgQuery.data.code} · Locale: {orgQuery.data.locale} · Timezone:{' '}
                  {orgQuery.data.timezone}
                </CardDescription>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant="outline" className="gap-1">
                <Bell className="h-3 w-3" />
                {data.unreadNotificationCount} unread notifications
              </Badge>
              <Link to="/organization">
                <Button type="button" variant="outline" size="sm">
                  Organization
                </Button>
              </Link>
            </div>
          </CardHeader>
        </Card>
      )}

      {/* Primary KPI Overview Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between">
              <span>Projects</span>
              <Briefcase className="h-4 w-4 text-muted-foreground" />
            </CardDescription>
            <CardTitle className="text-2xl">{totalProjects} Total</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {projectSummary.activeProjects} Active · {projectSummary.onHoldProjects} On Hold ·{' '}
            {projectSummary.completedProjects} Completed
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between">
              <span>Business Tasks</span>
              <ListChecks className="h-4 w-4 text-muted-foreground" />
            </CardDescription>
            <CardTitle className="text-2xl">{totalTasks} Total</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {taskSummary.openTasks} Open · {taskSummary.inProgressTasks} In Progress ·{' '}
            {taskSummary.blockedTasks} Blocked
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between">
              <span>Completed Tasks</span>
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            </CardDescription>
            <CardTitle className="text-2xl">{taskSummary.completedTasks}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Status DONE across accessible projects
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between">
              <span>Overdue Tasks</span>
              <AlertTriangle className="h-4 w-4 text-rose-700 dark:text-rose-400" aria-hidden="true" />
            </CardDescription>
            <CardTitle className="text-2xl text-rose-700 dark:text-rose-400">{taskSummary.overdueTasks}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Non-completed tasks past due date
          </CardContent>
        </Card>
      </div>

      {/* Distributions by Status (Real SQL Counts) */}
      {totalProjects === 0 && totalTasks === 0 ? (
        <EmptyState
          title="No operational projects or tasks recorded yet"
          description="Operational metrics stay at 0 until real projects and business tasks are created in PostgreSQL."
          action={
            canCreateProject ? (
              <Link to="/projects/new">
                <Button type="button" size="sm">
                  <Plus className="h-4 w-4" />
                  Create First Project
                </Button>
              </Link>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-6 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Project Distribution by Status</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5 text-xs">
              {Object.entries(projectSummary.byStatus).map(([statusKey, count]) => {
                const pct = totalProjects > 0 ? Math.round((count / totalProjects) * 100) : 0;
                return (
                  <div key={statusKey} className="space-y-1">
                    <div className="flex justify-between">
                      <span className="font-mono">{statusKey}</span>
                      <span>
                        {count} ({pct}%)
                      </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                      <div className="h-full bg-primary" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Task Distribution by Status</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5 text-xs">
              {Object.entries(taskSummary.byStatus).map(([statusKey, count]) => {
                const pct = totalTasks > 0 ? Math.round((count / totalTasks) * 100) : 0;
                return (
                  <div key={statusKey} className="space-y-1">
                    <div className="flex justify-between">
                      <span className="font-mono">{statusKey}</span>
                      <span>
                        {count} ({pct}%)
                      </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                      <div className="h-full bg-primary" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Department Workload Table */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Department Workload Overview</CardTitle>
          <CardDescription>
            Live project/task aggregates and configured AI Workforce counts per HQ floor
          </CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-border text-muted-foreground">
                <th className="py-2 pr-3 font-medium">Floor</th>
                <th className="py-2 pr-3 font-medium">Department</th>
                <th className="py-2 pr-3 font-medium">Projects</th>
                <th className="py-2 pr-3 font-medium">Open Tasks</th>
                <th className="py-2 pr-3 font-medium">Overdue</th>
                <th className="py-2 pr-3 font-medium">Done</th>
                <th className="py-2 font-medium">AI Agents</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {data.departmentWorkload.map((row) => (
                <tr key={row.departmentId}>
                  <td className="py-2.5 pr-3 font-mono">F{row.floorNumber}</td>
                  <td className="py-2.5 pr-3">
                    <Link
                      to={`/departments/${row.departmentId}`}
                      className="font-medium hover:underline"
                    >
                      {row.departmentName}
                    </Link>
                  </td>
                  <td className="py-2.5 pr-3">
                    {row.projectCount} ({row.activeProjectCount} active)
                  </td>
                  <td className="py-2.5 pr-3">{row.openTasks}</td>
                  <td className="py-2.5 pr-3 text-rose-700 dark:text-rose-400">{row.overdueTasks}</td>
                  <td className="py-2.5 pr-3">{row.completedTasks}</td>
                  <td className="py-2.5">{row.configuredAgentCount} configured</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      {/* Recent Projects, Recent Tasks & Activity */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-base">Recent Projects</CardTitle>
            <Link to="/projects" className="text-xs text-primary hover:underline">
              View All
            </Link>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            {data.recentProjects.length > 0 ? (
              data.recentProjects.map((p) => (
                <div key={p.id} className="rounded-md border border-border p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <Link to={`/projects/${p.id}`} className="font-semibold hover:underline">
                      {p.code} — {p.name}
                    </Link>
                    <ProjectStatusBadge status={p.status} />
                  </div>
                  <p className="mt-1 text-muted-foreground">{p.departmentName}</p>
                </div>
              ))
            ) : (
              <p className="text-muted-foreground">No recent projects.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-base">Recent Tasks</CardTitle>
            <Link to="/tasks" className="text-xs text-primary hover:underline">
              View All
            </Link>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            {data.recentTasks.length > 0 ? (
              data.recentTasks.map((t) => (
                <div key={t.id} className="rounded-md border border-border p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <Link to={`/tasks/${t.id}`} className="truncate font-semibold hover:underline">
                      {t.code} — {t.title}
                    </Link>
                    <TaskStatusBadge status={t.status} />
                  </div>
                  <div className="mt-1 flex items-center justify-between text-muted-foreground">
                    <span>{t.assigneeName ?? 'Unassigned'}</span>
                    <PriorityBadge priority={t.priority} />
                  </div>
                </div>
              ))
            ) : (
              <p className="text-muted-foreground">No recent tasks.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-base">Recent Activity</CardTitle>
            <Link to="/activity" className="text-xs text-primary hover:underline">
              Full Timeline
            </Link>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            {data.recentActivities.length > 0 ? (
              data.recentActivities.map((a) => (
                <div key={a.id} className="rounded-md border border-border p-2.5">
                  <p className="font-medium">{a.summary}</p>
                  <p className="mt-0.5 text-muted-foreground">
                    {a.eventType} · {new Date(a.createdAt).toLocaleString()}
                  </p>
                </div>
              ))
            ) : (
              <p className="text-muted-foreground">No business activity yet.</p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
