import type {
  ActivityEventDto,
  AgentProfileDto,
  DepartmentDto,
  DepartmentOverviewDto,
  ProjectDto,
  TaskDto
} from '@ch/contracts';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input
} from '@ch/ui';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  Briefcase,
  Cpu,
  History,
  Layers,
  Plus,
  Search,
  Users
} from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { apiFetch, apiFetchPaginated } from '../../shared/api-client.js';
import { useAuthStore } from '../../shared/auth-store.js';
import {
  AgentStatusBadge,
  AgentTierBadge,
  EmptyState,
  ErrorBanner,
  LoadingCard,
  PaginationControls,
  PriorityBadge,
  ProjectStatusBadge,
  TaskStatusBadge
} from '../../shared/components/StatePanels.js';

interface DepartmentMemberRow {
  id: string;
  userId: string;
  email: string;
  fullName: string;
  userStatus: string;
  memberRole: string;
  joinedAt: string;
}

type DeptTab = 'overview' | 'projects' | 'tasks' | 'members' | 'workforce' | 'activity';

export function DepartmentDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const canCreateProject = useAuthStore((s) => s.hasPermission('projects:create'));
  const [tab, setTab] = useState<DeptTab>('overview');
  const [projectSearch, setProjectSearch] = useState('');
  const [projectsPage, setProjectsPage] = useState(1);
  const [taskSearch, setTaskSearch] = useState('');
  const [tasksPage, setTasksPage] = useState(1);

  const departmentQuery = useQuery({
    queryKey: ['department', id],
    queryFn: () => apiFetch<DepartmentDto>(`/departments/${id}`),
    enabled: Boolean(id)
  });

  const overviewQuery = useQuery({
    queryKey: ['department', id, 'overview'],
    queryFn: () => apiFetch<DepartmentOverviewDto>(`/departments/${id}/overview`),
    enabled: Boolean(id) && tab === 'overview'
  });

  const projQs = new URLSearchParams({ page: String(projectsPage), limit: '10' });
  if (projectSearch.trim()) projQs.set('q', projectSearch.trim());

  const projectsQuery = useQuery({
    queryKey: ['department', id, 'projects', projectsPage, projectSearch],
    queryFn: () =>
      apiFetchPaginated<ProjectDto>(`/departments/${id}/projects?${projQs.toString()}`),
    enabled: Boolean(id) && tab === 'projects'
  });

  const taskQs = new URLSearchParams({ page: String(tasksPage), limit: '15' });
  if (taskSearch.trim()) taskQs.set('q', taskSearch.trim());

  const tasksQuery = useQuery({
    queryKey: ['department', id, 'tasks', tasksPage, taskSearch],
    queryFn: () =>
      apiFetchPaginated<TaskDto>(`/departments/${id}/tasks?${taskQs.toString()}`),
    enabled: Boolean(id) && tab === 'tasks'
  });

  const membersQuery = useQuery({
    queryKey: ['department', id, 'members'],
    queryFn: () => apiFetch<DepartmentMemberRow[]>(`/departments/${id}/members`),
    enabled: Boolean(id) && tab === 'members'
  });

  const workforceQuery = useQuery({
    queryKey: ['department', id, 'workforce'],
    queryFn: () => apiFetch<AgentProfileDto[]>(`/departments/${id}/workforce`),
    enabled: Boolean(id) && tab === 'workforce'
  });

  const activityQuery = useQuery({
    queryKey: ['department', id, 'activity'],
    queryFn: () =>
      apiFetchPaginated<ActivityEventDto>(`/departments/${id}/activity?limit=25`),
    enabled: Boolean(id) && tab === 'activity'
  });

  if (departmentQuery.isLoading) {
    return <LoadingCard label="Loading department workspace..." />;
  }

  if (departmentQuery.isError) {
    return <ErrorBanner error={departmentQuery.error} title="Department Load Error" />;
  }

  const dept = departmentQuery.data;
  if (!dept) return null;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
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
              {dept.floorNumber} · Order {dept.displayOrder}
            </p>
          </div>
        </div>

        {canCreateProject && dept.isActive && (
          <Link to={`/projects/new?departmentId=${dept.id}`}>
            <Button type="button" size="sm">
              <Plus className="h-4 w-4" />
              New Department Project
            </Button>
          </Link>
        )}
      </div>

      {/* 6 Operational Department Workspace Tabs */}
      <div
        className="flex flex-wrap gap-2 border-b border-border pb-2"
        role="tablist"
        aria-label="Department workspace sections"
      >
        {(
          [
            { key: 'overview', label: 'Overview', icon: Layers },
            { key: 'projects', label: 'Projects', icon: Briefcase },
            { key: 'tasks', label: 'Tasks', icon: Layers },
            { key: 'members', label: 'Human Members', icon: Users },
            { key: 'workforce', label: 'AI Workforce', icon: Cpu },
            { key: 'activity', label: 'Activity', icon: History }
          ] as const
        ).map((item, index, tabs) => {
          const Icon = item.icon;
          return (
            <Button
              key={item.key}
              id={`dept-tab-${item.key}`}
              type="button"
              role="tab"
              aria-selected={tab === item.key}
              aria-controls={`dept-tabpanel-${item.key}`}
              tabIndex={tab === item.key ? 0 : -1}
              variant={tab === item.key ? 'default' : 'ghost'}
              size="sm"
              onClick={() => setTab(item.key)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowRight') {
                  e.preventDefault();
                  const next = tabs[(index + 1) % tabs.length]!;
                  setTab(next.key);
                  document.getElementById(`dept-tab-${next.key}`)?.focus();
                } else if (e.key === 'ArrowLeft') {
                  e.preventDefault();
                  const prev = tabs[(index - 1 + tabs.length) % tabs.length]!;
                  setTab(prev.key);
                  document.getElementById(`dept-tab-${prev.key}`)?.focus();
                }
              }}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              {item.label}
            </Button>
          );
        })}
      </div>

      {/* TAB 1: Overview */}
      {tab === 'overview' && (
        <div id="dept-tabpanel-overview" role="tabpanel" aria-labelledby="dept-tab-overview">
        {overviewQuery.isLoading ? (
          <LoadingCard label="Loading department operational metrics..." />
        ) : overviewQuery.isError ? (
          <ErrorBanner error={overviewQuery.error} />
        ) : overviewQuery.data && (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              <Card>
                <CardHeader className="pb-2">
                  <CardDescription>Projects</CardDescription>
                  <CardTitle className="text-2xl">{overviewQuery.data.projectCount}</CardTitle>
                </CardHeader>
                <CardContent className="text-xs text-muted-foreground">
                  {overviewQuery.data.activeProjectCount} Active
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <CardDescription>Total Tasks</CardDescription>
                  <CardTitle className="text-2xl">{overviewQuery.data.totalTasks}</CardTitle>
                </CardHeader>
                <CardContent className="text-xs text-muted-foreground">
                  {overviewQuery.data.openTasks} Open
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <CardDescription>Completed Tasks</CardDescription>
                  <CardTitle className="text-2xl">{overviewQuery.data.completedTasks}</CardTitle>
                </CardHeader>
                <CardContent className="text-xs text-muted-foreground">Done</CardContent>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <CardDescription>Overdue Tasks</CardDescription>
                  <CardTitle className="text-2xl text-rose-700 dark:text-rose-400">
                    {overviewQuery.data.overdueTasks}
                  </CardTitle>
                </CardHeader>
                <CardContent className="text-xs text-muted-foreground">Past due date</CardContent>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <CardDescription>AI Workforce Configured</CardDescription>
                  <CardTitle className="text-2xl">
                    {overviewQuery.data.configuredWorkforceCount}/
                    {overviewQuery.data.totalWorkforceCount}
                  </CardTitle>
                </CardHeader>
                <CardContent className="text-xs text-muted-foreground">
                  Configuration registry only
                </CardContent>
              </Card>
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Department Charter</CardTitle>
                  <CardDescription>
                    Manager: {overviewQuery.data.managerName ?? 'Unassigned'}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 text-sm">
                  <p className="text-muted-foreground">
                    {dept.description || 'No description provided.'}
                  </p>
                  <pre className="overflow-x-auto rounded-md border border-border bg-muted/40 p-3 font-mono text-xs">
                    {JSON.stringify(dept.config, null, 2)}
                  </pre>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Recent Department Activities</CardTitle>
                </CardHeader>
                <CardContent>
                  {overviewQuery.data.recentActivities.length > 0 ? (
                    <div className="divide-y divide-border">
                      {overviewQuery.data.recentActivities.map((act) => (
                        <div key={act.id} className="py-2 text-xs">
                          <p className="font-medium">{act.summary}</p>
                          <p className="text-muted-foreground">
                            {act.eventType} · {new Date(act.createdAt).toLocaleString()}
                          </p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">No department activities yet.</p>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        )}
        </div>
      )}

      {/* TAB 2: Projects */}
      {tab === 'projects' && (
        <div id="dept-tabpanel-projects" role="tabpanel" aria-labelledby="dept-tab-projects">
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
            <CardTitle className="text-base">Department Projects</CardTitle>
            <div className="relative w-64">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                aria-label="Search department projects"
                placeholder="Filter projects..."
                value={projectSearch}
                onChange={(e) => {
                  setProjectSearch(e.target.value);
                  setProjectsPage(1);
                }}
                className="pl-8"
              />
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {projectsQuery.isLoading ? (
              <LoadingCard label="Loading projects..." />
            ) : projectsQuery.isError ? (
              <ErrorBanner error={projectsQuery.error} />
            ) : projectsQuery.data && projectsQuery.data.items.length === 0 ? (
              <EmptyState
                title="No projects in this department"
                description="Create a project assigned to this department to begin organizing tasks."
              />
            ) : (
              projectsQuery.data && (
                <>
                  <div className="divide-y divide-border">
                    {projectsQuery.data.items.map((p) => (
                      <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs">
                        <div>
                          <div className="flex items-center gap-2">
                            <Badge variant="outline" className="font-mono">{p.code}</Badge>
                            <Link to={`/projects/${p.id}`} className="text-sm font-semibold hover:underline">
                              {p.name}
                            </Link>
                            <ProjectStatusBadge status={p.status} />
                            <PriorityBadge priority={p.priority} />
                          </div>
                          <p className="mt-0.5 text-muted-foreground">{p.summary || 'No summary'}</p>
                        </div>
                        <Link to={`/projects/${p.id}`}>
                          <Button type="button" variant="outline" size="sm">Open</Button>
                        </Link>
                      </div>
                    ))}
                  </div>
                  <PaginationControls
                    pagination={projectsQuery.data.pagination}
                    onPageChange={setProjectsPage}
                  />
                </>
              )
            )}
          </CardContent>
        </Card>
        </div>
      )}

      {/* TAB 3: Tasks */}
      {tab === 'tasks' && (
        <div id="dept-tabpanel-tasks" role="tabpanel" aria-labelledby="dept-tab-tasks">
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
            <CardTitle className="text-base">Department Tasks</CardTitle>
            <div className="relative w-64">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                aria-label="Search department tasks"
                placeholder="Filter tasks..."
                value={taskSearch}
                onChange={(e) => {
                  setTaskSearch(e.target.value);
                  setTasksPage(1);
                }}
                className="pl-8"
              />
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {tasksQuery.isLoading ? (
              <LoadingCard label="Loading tasks..." />
            ) : tasksQuery.isError ? (
              <ErrorBanner error={tasksQuery.error} />
            ) : tasksQuery.data && tasksQuery.data.items.length === 0 ? (
              <EmptyState
                title="No tasks in this department"
                description="Tasks created inside this department's projects appear here."
              />
            ) : (
              tasksQuery.data && (
                <>
                  <div className="divide-y divide-border">
                    {tasksQuery.data.items.map((t) => (
                      <div key={t.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs">
                        <div>
                          <div className="flex items-center gap-2">
                            <Badge variant="outline" className="font-mono">{t.code}</Badge>
                            <Link to={`/tasks/${t.id}`} className="text-sm font-semibold hover:underline">
                              {t.title}
                            </Link>
                            <TaskStatusBadge status={t.status} />
                            <PriorityBadge priority={t.priority} />
                          </div>
                          <p className="mt-0.5 text-muted-foreground">
                            Assignee: {t.assigneeName ?? 'Unassigned'} · Project: {t.projectName}
                          </p>
                        </div>
                        <Link to={`/tasks/${t.id}`}>
                          <Button type="button" variant="outline" size="sm">Inspect</Button>
                        </Link>
                      </div>
                    ))}
                  </div>
                  <PaginationControls
                    pagination={tasksQuery.data.pagination}
                    onPageChange={setTasksPage}
                  />
                </>
              )
            )}
          </CardContent>
        </Card>
        </div>
      )}

      {/* TAB 4: Human Members */}
      {tab === 'members' && (
        <div id="dept-tabpanel-members" role="tabpanel" aria-labelledby="dept-tab-members">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Human Department Members</CardTitle>
            <CardDescription>Actual human user accounts enrolled in {dept.name}</CardDescription>
          </CardHeader>
          <CardContent>
            {membersQuery.isLoading ? (
              <LoadingCard label="Loading human members..." />
            ) : membersQuery.isError ? (
              <ErrorBanner error={membersQuery.error} />
            ) : membersQuery.data && membersQuery.data.length === 0 ? (
              <EmptyState
                title="No human members assigned"
                description="No human employees are currently assigned directly to this department."
              />
            ) : (
              <div className="divide-y divide-border">
                {membersQuery.data?.map((m) => (
                  <div key={m.id} className="flex items-center justify-between py-2.5 text-xs">
                    <div>
                      <p className="text-sm font-medium">{m.fullName}</p>
                      <p className="text-muted-foreground">{m.email}</p>
                    </div>
                    <Badge variant="secondary">{m.memberRole}</Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
        </div>
      )}

      {/* TAB 5: AI Workforce */}
      {tab === 'workforce' && (
        <div id="dept-tabpanel-workforce" role="tabpanel" aria-labelledby="dept-tab-workforce">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-base">Configured AI Workforce</CardTitle>
              <CardDescription>
                Configuration-only Phase 1.2 agent profiles (runtime execution arrives in Phase 2+)
              </CardDescription>
            </div>
            <Link to="/workforce">
              <Button type="button" variant="outline" size="sm">
                Open Workforce Registry
              </Button>
            </Link>
          </CardHeader>
          <CardContent>
            {workforceQuery.isLoading ? (
              <LoadingCard label="Loading AI workforce..." />
            ) : workforceQuery.isError ? (
              <ErrorBanner error={workforceQuery.error} />
            ) : workforceQuery.data && workforceQuery.data.length === 0 ? (
              <EmptyState
                title="No AI agents configured for this department"
                description="Assign AI employee blueprints from the Workforce Registry."
              />
            ) : (
              <div className="divide-y divide-border">
                {workforceQuery.data?.map((agent) => (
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
            )}
          </CardContent>
        </Card>
        </div>
      )}

      {/* TAB 6: Activity */}
      {tab === 'activity' && (
        <div id="dept-tabpanel-activity" role="tabpanel" aria-labelledby="dept-tab-activity">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Department Activity Feed</CardTitle>
          </CardHeader>
          <CardContent>
            {activityQuery.isLoading ? (
              <LoadingCard label="Loading department activity..." />
            ) : activityQuery.isError ? (
              <ErrorBanner error={activityQuery.error} />
            ) : activityQuery.data && activityQuery.data.items.length === 0 ? (
              <EmptyState
                title="No department activity yet"
                description="Operations inside this department's projects and tasks will appear here."
              />
            ) : (
              <div className="divide-y divide-border">
                {activityQuery.data?.items.map((act) => (
                  <div key={act.id} className="py-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">{act.summary}</span>
                      <span className="text-muted-foreground">
                        {new Date(act.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-muted-foreground">
                      <code className="font-mono">{act.eventType}</code> ·{' '}
                      {act.actorName ?? act.actorEmail ?? 'User'}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
        </div>
      )}
    </div>
  );
}
