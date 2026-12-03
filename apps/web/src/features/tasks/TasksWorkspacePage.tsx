import type {
  ChangeTaskStatusDto,
  CreateTaskDto,
  DepartmentDto,
  ProjectDto,
  TaskDto,
  TaskPriority,
  TaskStatus,
  UserListItem
} from '@ch/contracts';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input
} from '@ch/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Columns3, List, Plus, Search } from 'lucide-react';
import { useState, type DragEvent, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { apiFetch, apiFetchPaginated } from '../../shared/api-client.js';
import { useAuthStore } from '../../shared/auth-store.js';
import {
  EmptyState,
  ErrorBanner,
  LoadingCard,
  ModalDialog,
  PaginationControls,
  PriorityBadge,
  TaskStatusBadge
} from '../../shared/components/StatePanels.js';

const KANBAN_COLUMNS: TaskStatus[] = [
  'BACKLOG',
  'TODO',
  'IN_PROGRESS',
  'BLOCKED',
  'IN_REVIEW',
  'DONE',
  'CANCELLED'
];

export function TasksWorkspacePage() {
  const queryClient = useQueryClient();
  const canCreate = useAuthStore((s) => s.hasPermission('tasks:create'));
  const canUpdate = useAuthStore((s) => s.hasPermission('tasks:update'));
  const [searchParams] = useSearchParams();

  const [viewMode, setViewMode] = useState<'list' | 'board'>('list');
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState(searchParams.get('q') ?? '');
  const [projectId, setProjectId] = useState(searchParams.get('projectId') ?? '');
  const [departmentId, setDepartmentId] = useState(searchParams.get('departmentId') ?? '');
  const [statusFilter, setStatusFilter] = useState<'' | TaskStatus>('');
  const [priorityFilter, setPriorityFilter] = useState<'' | TaskPriority>('');
  const [overdueOnly, setOverdueOnly] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [newProjectId, setNewProjectId] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newPriority, setNewPriority] = useState<TaskPriority>('NORMAL');
  const [newAssigneeId, setNewAssigneeId] = useState('');
  const [newDueDate, setNewDueDate] = useState('');

  const [draggedTask, setDraggedTask] = useState<TaskDto | null>(null);

  const projectsQuery = useQuery({
    queryKey: ['projects', 'tasks-filter'],
    queryFn: () => apiFetchPaginated<ProjectDto>('/projects?limit=100')
  });

  const departmentsQuery = useQuery({
    queryKey: ['departments', 'tasks-filter'],
    queryFn: () => apiFetch<DepartmentDto[]>('/departments')
  });

  const usersQuery = useQuery({
    queryKey: ['users', 'tasks-workspace'],
    queryFn: () => apiFetch<UserListItem[]>('/users'),
    enabled: createOpen
  });

  const limit = viewMode === 'board' ? 100 : 15;
  const qs = new URLSearchParams({ page: String(viewMode === 'board' ? 1 : page), limit: String(limit) });
  if (search.trim()) qs.set('q', search.trim());
  if (projectId) qs.set('projectId', projectId);
  if (departmentId) qs.set('departmentId', departmentId);
  if (statusFilter) qs.set('status', statusFilter);
  if (priorityFilter) qs.set('priority', priorityFilter);
  if (overdueOnly) qs.set('overdueOnly', 'true');

  const tasksQuery = useQuery({
    queryKey: ['tasks', viewMode, page, search, projectId, departmentId, statusFilter, priorityFilter, overdueOnly],
    queryFn: () => apiFetchPaginated<TaskDto>(`/tasks?${qs.toString()}`)
  });

  const createMutation = useMutation({
    mutationFn: (payload: CreateTaskDto) =>
      apiFetch<TaskDto>('/tasks', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard-overview'] });
      setCreateOpen(false);
      setNewTitle('');
      setNewAssigneeId('');
      setNewDueDate('');
    }
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: ChangeTaskStatusDto }) =>
      apiFetch<TaskDto>(`/tasks/${id}/status`, {
        method: 'POST',
        body: JSON.stringify(payload)
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard-overview'] });
    }
  });

  const handleCreateSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!newProjectId || !newTitle.trim()) return;
    createMutation.mutate({
      projectId: newProjectId,
      title: newTitle.trim(),
      priority: newPriority,
      assigneeUserId: newAssigneeId || null,
      dueDate: newDueDate ? new Date(newDueDate).toISOString() : null
    });
  };

  const handleDropOnColumn = (e: DragEvent, targetStatus: TaskStatus) => {
    e.preventDefault();
    if (!draggedTask || draggedTask.status === targetStatus) {
      setDraggedTask(null);
      return;
    }
    statusMutation.mutate({
      id: draggedTask.id,
      payload: { status: targetStatus, version: draggedTask.version }
    });
    setDraggedTask(null);
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Business Tasks</h1>
          <p className="text-sm text-muted-foreground">
            Human-managed operational tasks organized across departments and projects.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-md border border-border bg-card p-0.5">
            <Button
              type="button"
              variant={viewMode === 'list' ? 'default' : 'ghost'}
              size="sm"
              onClick={() => setViewMode('list')}
            >
              <List className="h-4 w-4" />
              List
            </Button>
            <Button
              type="button"
              variant={viewMode === 'board' ? 'default' : 'ghost'}
              size="sm"
              onClick={() => setViewMode('board')}
            >
              <Columns3 className="h-4 w-4" />
              Kanban
            </Button>
          </div>
          {canCreate && (
            <Button type="button" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" />
              New Task
            </Button>
          )}
        </div>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="grid gap-3 p-4 md:grid-cols-6">
          <div className="relative md:col-span-2">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              aria-label="Search tasks"
              placeholder="Search task code or title..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="pl-8"
            />
          </div>
          <select
            aria-label="Filter tasks by project"
            value={projectId}
            onChange={(e) => {
              setProjectId(e.target.value);
              setPage(1);
            }}
            className="h-9 rounded-md border border-input bg-background px-2 text-sm"
          >
            <option value="">All Projects</option>
            {projectsQuery.data?.items.map((p) => (
              <option key={p.id} value={p.id}>
                {p.code} — {p.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter tasks by department"
            value={departmentId}
            onChange={(e) => {
              setDepartmentId(e.target.value);
              setPage(1);
            }}
            className="h-9 rounded-md border border-input bg-background px-2 text-sm"
          >
            <option value="">All Departments</option>
            {departmentsQuery.data?.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter tasks by status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as '' | TaskStatus);
              setPage(1);
            }}
            className="h-9 rounded-md border border-input bg-background px-2 text-sm"
          >
            <option value="">All Statuses</option>
            {KANBAN_COLUMNS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <div className="flex items-center gap-2">
            <select
              aria-label="Filter tasks by priority"
              value={priorityFilter}
              onChange={(e) => {
                setPriorityFilter(e.target.value as '' | TaskPriority);
                setPage(1);
              }}
              className="h-9 flex-1 rounded-md border border-input bg-background px-2 text-sm"
            >
              <option value="">All Priorities</option>
              <option value="LOW">LOW</option>
              <option value="NORMAL">NORMAL</option>
              <option value="HIGH">HIGH</option>
              <option value="URGENT">URGENT</option>
            </select>
            <label className="flex items-center gap-1 text-xs">
              <input
                type="checkbox"
                checked={overdueOnly}
                onChange={(e) => {
                  setOverdueOnly(e.target.checked);
                  setPage(1);
                }}
              />
              Overdue
            </label>
          </div>
        </CardContent>
      </Card>

      {tasksQuery.isError && <ErrorBanner error={tasksQuery.error} title="Failed to Load Tasks" />}
      {statusMutation.isError && (
        <ErrorBanner error={statusMutation.error} title="Status Transition Rejected" />
      )}

      {tasksQuery.isLoading ? (
        <LoadingCard label="Loading tasks..." />
      ) : tasksQuery.data && tasksQuery.data.items.length === 0 ? (
        <EmptyState
          title="No matching tasks"
          description="Adjust your filters or create a new task inside an active project."
        />
      ) : (
        tasksQuery.data &&
        (viewMode === 'list' ? (
          <Card>
            <CardContent className="space-y-4 pt-4">
              <div className="divide-y divide-border">
                {tasksQuery.data.items.map((task) => (
                  <div
                    key={task.id}
                    className="flex flex-wrap items-center justify-between gap-4 py-3 text-xs"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="outline" className="font-mono">
                          {task.code}
                        </Badge>
                        <Link
                          to={`/tasks/${task.id}`}
                          className="text-sm font-semibold hover:underline"
                        >
                          {task.title}
                        </Link>
                        <TaskStatusBadge status={task.status} />
                        <PriorityBadge priority={task.priority} />
                      </div>
                      <p className="text-muted-foreground">
                        {task.projectName} ({task.departmentName}) · Assignee:{' '}
                        <strong className="text-foreground">
                          {task.assigneeName ?? 'Unassigned'}
                        </strong>
                        {task.dueDate && ` · Due ${new Date(task.dueDate).toLocaleDateString()}`}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {canUpdate && task.status !== 'DONE' && task.status !== 'CANCELLED' && (
                        <select
                          aria-label={`Change status for ${task.code}`}
                          value={task.status}
                          disabled={statusMutation.isPending}
                          onChange={(e) =>
                            statusMutation.mutate({
                              id: task.id,
                              payload: {
                                status: e.target.value as TaskStatus,
                                version: task.version
                              }
                            })
                          }
                          className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                        >
                          {KANBAN_COLUMNS.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      )}
                      <Link to={`/tasks/${task.id}`}>
                        <Button type="button" variant="outline" size="sm">
                          Details
                        </Button>
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
              <PaginationControls
                pagination={tasksQuery.data.pagination}
                onPageChange={setPage}
              />
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-3 overflow-x-auto pb-2 md:grid-cols-3 lg:grid-cols-7">
            {KANBAN_COLUMNS.map((colStatus) => {
              const colTasks = tasksQuery.data.items.filter((t) => t.status === colStatus);
              return (
                <Card
                  key={colStatus}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => handleDropOnColumn(e, colStatus)}
                  className="min-w-[210px] bg-muted/20"
                >
                  <CardHeader className="p-3 pb-2">
                    <CardTitle className="flex items-center justify-between text-xs font-semibold">
                      <span>{colStatus}</span>
                      <Badge variant="secondary">{colTasks.length}</Badge>
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2 p-2">
                    {colTasks.map((task) => (
                      <div
                        key={task.id}
                        draggable={canUpdate}
                        onDragStart={() => setDraggedTask(task)}
                        className="rounded-md border border-border bg-card p-2.5 text-xs shadow-xs"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-mono text-[10px] text-muted-foreground">
                            {task.code}
                          </span>
                          <PriorityBadge priority={task.priority} />
                        </div>
                        <Link
                          to={`/tasks/${task.id}`}
                          className="mt-1 block font-medium hover:underline"
                        >
                          {task.title}
                        </Link>
                        <p className="mt-1 truncate text-[11px] text-muted-foreground">
                          {task.assigneeName ?? 'Unassigned'}
                        </p>
                        {canUpdate && task.status !== 'DONE' && task.status !== 'CANCELLED' && (
                          <select
                            aria-label={`Move ${task.code} status`}
                            value={task.status}
                            disabled={statusMutation.isPending}
                            onChange={(e) =>
                              statusMutation.mutate({
                                id: task.id,
                                payload: {
                                  status: e.target.value as TaskStatus,
                                  version: task.version
                                }
                              })
                            }
                            className="mt-2 h-7 w-full rounded border border-input bg-background px-1.5 text-[11px]"
                          >
                            {KANBAN_COLUMNS.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    ))}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        ))
      )}

      {/* Create Task Modal */}
      <ModalDialog
        open={createOpen}
        title="Create Business Task"
        description="Assign only to active human team members."
        onClose={() => setCreateOpen(false)}
      >
        <form onSubmit={handleCreateSubmit} className="space-y-4">
          {createMutation.isError && <ErrorBanner error={createMutation.error} />}
          <div className="space-y-1.5">
            <label htmlFor="new-task-proj" className="text-xs font-medium">
              Project
            </label>
            <select
              id="new-task-proj"
              value={newProjectId}
              onChange={(e) => setNewProjectId(e.target.value)}
              className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="">Select project...</option>
              {projectsQuery.data?.items
                .filter((p) => p.status !== 'ARCHIVED')
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} — {p.name}
                  </option>
                ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="new-task-title" className="text-xs font-medium">
              Title
            </label>
            <Input
              id="new-task-title"
              placeholder="Draft Q4 operations SOP"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="new-task-prio" className="text-xs font-medium">
                Priority
              </label>
              <select
                id="new-task-prio"
                value={newPriority}
                onChange={(e) => setNewPriority(e.target.value as TaskPriority)}
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="LOW">LOW</option>
                <option value="NORMAL">NORMAL</option>
                <option value="HIGH">HIGH</option>
                <option value="URGENT">URGENT</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="new-task-due" className="text-xs font-medium">
                Due Date
              </label>
              <Input
                id="new-task-due"
                type="date"
                value={newDueDate}
                onChange={(e) => setNewDueDate(e.target.value)}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="new-task-assignee" className="text-xs font-medium">
              Human Assignee
            </label>
            <select
              id="new-task-assignee"
              value={newAssigneeId}
              onChange={(e) => setNewAssigneeId(e.target.value)}
              className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="">Unassigned</option>
              {usersQuery.data
                ?.filter((u) => u.status === 'ACTIVE')
                .map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.fullName} ({u.email})
                  </option>
                ))}
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={!newProjectId || !newTitle.trim() || createMutation.isPending}
            >
              {createMutation.isPending ? 'Creating...' : 'Create Task'}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
