import type {
  DepartmentDto,
  ProjectDto,
  ProjectPriority,
  ProjectStatus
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
import { Briefcase, Plus, Search } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { apiFetch, apiFetchPaginated } from '../../shared/api-client.js';
import { useAuthStore } from '../../shared/auth-store.js';
import {
  EmptyState,
  ErrorBanner,
  LoadingCard,
  PaginationControls,
  PriorityBadge,
  ProjectStatusBadge
} from '../../shared/components/StatePanels.js';

export function ProjectsListPage() {
  const canCreate = useAuthStore((s) => s.hasPermission('projects:create'));
  const [searchParams] = useSearchParams();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState(searchParams.get('q') ?? '');
  const [departmentId, setDepartmentId] = useState(searchParams.get('departmentId') ?? '');
  const [status, setStatus] = useState<'' | ProjectStatus>('');
  const [priority, setPriority] = useState<'' | ProjectPriority>('');
  const [sort, setSort] = useState('-updatedAt');

  const departmentsQuery = useQuery({
    queryKey: ['departments', 'projects-filter'],
    queryFn: () => apiFetch<DepartmentDto[]>('/departments')
  });

  const qs = new URLSearchParams({ page: String(page), limit: '10', sort });
  if (search.trim()) qs.set('q', search.trim());
  if (departmentId) qs.set('departmentId', departmentId);
  if (status) qs.set('status', status);
  if (priority) qs.set('priority', priority);

  const projectsQuery = useQuery({
    queryKey: ['projects', page, search, departmentId, status, priority, sort],
    queryFn: () => apiFetchPaginated<ProjectDto>(`/projects?${qs.toString()}`)
  });

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Projects</h1>
          <p className="text-sm text-muted-foreground">
            Manage department initiatives, project teams, deliverables, and task progress.
          </p>
        </div>
        {canCreate && (
          <Link to="/projects/new">
            <Button type="button">
              <Plus className="h-4 w-4" />
              New Project
            </Button>
          </Link>
        )}
      </div>

      <Card>
        <CardContent className="grid gap-3 p-4 md:grid-cols-5">
          <div className="relative md:col-span-2">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              aria-label="Search projects"
              placeholder="Search project code, name, or summary..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="pl-8"
            />
          </div>

          <select
            aria-label="Filter projects by department"
            value={departmentId}
            onChange={(e) => {
              setDepartmentId(e.target.value);
              setPage(1);
            }}
            className="h-9 rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="">All Departments</option>
            {departmentsQuery.data?.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter projects by status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as '' | ProjectStatus);
              setPage(1);
            }}
            className="h-9 rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="">All Active & Draft</option>
            <option value="DRAFT">DRAFT</option>
            <option value="ACTIVE">ACTIVE</option>
            <option value="ON_HOLD">ON_HOLD</option>
            <option value="COMPLETED">COMPLETED</option>
            <option value="ARCHIVED">ARCHIVED</option>
          </select>

          <div className="flex gap-2">
            <select
              aria-label="Filter projects by priority"
              value={priority}
              onChange={(e) => {
                setPriority(e.target.value as '' | ProjectPriority);
                setPage(1);
              }}
              className="h-9 flex-1 rounded-md border border-input bg-background px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="">All Priorities</option>
              <option value="LOW">LOW</option>
              <option value="NORMAL">NORMAL</option>
              <option value="HIGH">HIGH</option>
              <option value="URGENT">URGENT</option>
            </select>
            <select
              aria-label="Sort projects"
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              className="h-9 rounded-md border border-input bg-background px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="-updatedAt">Recent</option>
              <option value="dueDate">Due Date</option>
              <option value="name">Name (A-Z)</option>
            </select>
          </div>
        </CardContent>
      </Card>

      {projectsQuery.isError ? (
        <ErrorBanner error={projectsQuery.error} title="Failed to Load Projects" />
      ) : projectsQuery.isLoading ? (
        <LoadingCard label="Loading projects..." />
      ) : projectsQuery.data && projectsQuery.data.items.length === 0 ? (
        <EmptyState
          title="No projects found"
          description="Create your first corporate project to start organizing tasks, human team members, and deliverables."
          action={
            canCreate ? (
              <Link to="/projects/new">
                <Button type="button" size="sm">
                  <Plus className="h-4 w-4" />
                  Create Project
                </Button>
              </Link>
            ) : undefined
          }
        />
      ) : (
        projectsQuery.data && (
          <div className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2">
              {projectsQuery.data.items.map((proj) => (
                <Card key={proj.id} className="flex flex-col justify-between">
                  <CardHeader className="pb-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="outline" className="font-mono text-xs">
                          {proj.code}
                        </Badge>
                        <ProjectStatusBadge status={proj.status} />
                        <PriorityBadge priority={proj.priority} />
                      </div>
                      {proj.departmentName && (
                        <span className="text-xs text-muted-foreground">
                          {proj.departmentName}
                        </span>
                      )}
                    </div>
                    <CardTitle className="mt-2 text-base">
                      <Link to={`/projects/${proj.id}`} className="hover:underline">
                        {proj.name}
                      </Link>
                    </CardTitle>
                    <CardDescription className="line-clamp-2">
                      {proj.summary || proj.description || 'No project summary provided.'}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3 border-t border-border pt-3 text-xs">
                    {proj.stats && (
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-muted-foreground">
                          <span>
                            Tasks: {proj.stats.completedTasks}/{proj.stats.nonCancelledTasks} done
                          </span>
                          <span className="font-medium text-foreground">
                            {proj.stats.progressPercent}%
                          </span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                          <div
                            className="h-full bg-primary transition-all"
                            style={{ width: `${proj.stats.progressPercent}%` }}
                          />
                        </div>
                      </div>
                    )}
                    <div className="flex items-center justify-between text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <Briefcase className="h-3.5 w-3.5" />
                        Owner: {proj.ownerName ?? 'Owner'}
                      </span>
                      <Link to={`/projects/${proj.id}`}>
                        <Button type="button" variant="outline" size="sm">
                          Open Workspace
                        </Button>
                      </Link>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
            <PaginationControls
              pagination={projectsQuery.data.pagination}
              onPageChange={setPage}
            />
          </div>
        )
      )}
    </div>
  );
}
