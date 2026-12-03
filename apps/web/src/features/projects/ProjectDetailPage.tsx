import type {
  ActivityEventDto,
  AddProjectMemberDto,
  CreateTaskDto,
  ProjectDto,
  ProjectMemberDto,
  ProjectMemberRole,
  ProjectPriority,
  TaskDto,
  TaskPriority,
  UpdateProjectDto,
  UserListItem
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
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  ArrowLeft,
  Edit3,
  Plus,
  Trash2,
  UserPlus
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import { apiFetch, apiFetchPaginated } from '../../shared/api-client.js';
import { useAuthStore } from '../../shared/auth-store.js';
import { FileAttachmentsPanel } from '../../shared/components/FileAttachmentsPanel.js';
import {
  EmptyState,
  ErrorBanner,
  LoadingCard,
  ModalDialog,
  PaginationControls,
  PriorityBadge,
  ProjectStatusBadge,
  TaskStatusBadge
} from '../../shared/components/StatePanels.js';

type ProjectTab = 'overview' | 'tasks' | 'members' | 'files' | 'activity';

export function ProjectDetailPage() {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const canUpdate = useAuthStore((s) => s.hasPermission('projects:update'));
  const canArchive = useAuthStore((s) => s.hasPermission('projects:archive'));
  const canManageMembers = useAuthStore((s) => s.hasPermission('projects:members:manage'));
  const canCreateTask = useAuthStore((s) => s.hasPermission('tasks:create'));

  const [tab, setTab] = useState<ProjectTab>('overview');
  const [tasksPage, setTasksPage] = useState(1);
  const [editOpen, setEditOpen] = useState(false);
  const [newTaskOpen, setNewTaskOpen] = useState(false);

  const [editName, setEditName] = useState('');
  const [editSummary, setEditSummary] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editStatus, setEditStatus] = useState<'DRAFT' | 'ACTIVE' | 'ON_HOLD' | 'COMPLETED'>('ACTIVE');
  const [editPriority, setEditPriority] = useState<ProjectPriority>('NORMAL');

  const [taskTitle, setTaskTitle] = useState('');
  const [taskPriority, setTaskPriority] = useState<TaskPriority>('NORMAL');
  const [taskAssigneeId, setTaskAssigneeId] = useState('');
  const [taskDueDate, setTaskDueDate] = useState('');

  const [memberUserId, setMemberUserId] = useState('');
  const [memberRole, setMemberRole] = useState<ProjectMemberRole>('CONTRIBUTOR');

  const projectQuery = useQuery({
    queryKey: ['project', id],
    queryFn: () => apiFetch<ProjectDto>(`/projects/${id}`),
    enabled: Boolean(id)
  });

  const tasksQuery = useQuery({
    queryKey: ['project', id, 'tasks', tasksPage],
    queryFn: () =>
      apiFetchPaginated<TaskDto>(`/projects/${id}/tasks?page=${tasksPage}&limit=15`),
    enabled: Boolean(id) && tab === 'tasks'
  });

  const membersQuery = useQuery({
    queryKey: ['project', id, 'members'],
    queryFn: () => apiFetch<ProjectMemberDto[]>(`/projects/${id}/members`),
    enabled: Boolean(id) && tab === 'members'
  });

  const activityQuery = useQuery({
    queryKey: ['project', id, 'activity'],
    queryFn: () => apiFetchPaginated<ActivityEventDto>(`/projects/${id}/activity?limit=25`),
    enabled: Boolean(id) && tab === 'activity'
  });

  const usersQuery = useQuery({
    queryKey: ['users', 'project-workspace'],
    queryFn: () => apiFetch<UserListItem[]>('/users'),
    enabled: tab === 'members' || newTaskOpen
  });

  const updateMutation = useMutation({
    mutationFn: (payload: UpdateProjectDto) =>
      apiFetch<ProjectDto>(`/projects/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload)
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['project', id] });
      void queryClient.invalidateQueries({ queryKey: ['projects'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard-overview'] });
      setEditOpen(false);
    }
  });

  const archiveMutation = useMutation({
    mutationFn: () => apiFetch<ProjectDto>(`/projects/${id}/archive`, { method: 'POST' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['project', id] });
      void queryClient.invalidateQueries({ queryKey: ['projects'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard-overview'] });
    }
  });

  const createTaskMutation = useMutation({
    mutationFn: (payload: CreateTaskDto) =>
      apiFetch<TaskDto>('/tasks', {
        method: 'POST',
        body: JSON.stringify(payload)
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['project', id] });
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard-overview'] });
      setNewTaskOpen(false);
      setTaskTitle('');
      setTaskAssigneeId('');
      setTaskDueDate('');
    }
  });

  const addMemberMutation = useMutation({
    mutationFn: (payload: AddProjectMemberDto) =>
      apiFetch<ProjectMemberDto[]>(`/projects/${id}/members`, {
        method: 'POST',
        body: JSON.stringify(payload)
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['project', id, 'members'] });
      void queryClient.invalidateQueries({ queryKey: ['project', id, 'activity'] });
      setMemberUserId('');
    }
  });

  const removeMemberMutation = useMutation({
    mutationFn: (userId: string) =>
      apiFetch<{ removed: boolean }>(`/projects/${id}/members/${userId}`, {
        method: 'DELETE'
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['project', id, 'members'] });
      void queryClient.invalidateQueries({ queryKey: ['project', id, 'activity'] });
    }
  });

  if (projectQuery.isLoading) {
    return <LoadingCard label="Loading project workspace..." />;
  }
  if (projectQuery.isError) {
    return <ErrorBanner error={projectQuery.error} title="Unable to Load Project" />;
  }

  const project = projectQuery.data;
  if (!project) return null;

  const openEditModal = () => {
    setEditName(project.name);
    setEditSummary(project.summary ?? '');
    setEditDescription(project.description ?? '');
    setEditStatus(
      project.status === 'ARCHIVED' ? 'ACTIVE' : project.status
    );
    setEditPriority(project.priority);
    setEditOpen(true);
  };

  const handleEditSubmit = (e: FormEvent) => {
    e.preventDefault();
    updateMutation.mutate({
      name: editName.trim(),
      summary: editSummary.trim() || null,
      description: editDescription.trim() || null,
      status: editStatus,
      priority: editPriority,
      version: project.version
    });
  };

  const handleCreateTask = (e: FormEvent) => {
    e.preventDefault();
    createTaskMutation.mutate({
      projectId: project.id,
      title: taskTitle.trim(),
      priority: taskPriority,
      assigneeUserId: taskAssigneeId || null,
      dueDate: taskDueDate ? new Date(taskDueDate).toISOString() : null
    });
  };

  const handleAddMember = (e: FormEvent) => {
    e.preventDefault();
    if (!memberUserId) return;
    addMemberMutation.mutate({ userId: memberUserId, role: memberRole });
  };

  const stats = project.stats;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link to="/projects">
            <Button type="button" variant="outline" size="sm">
              <ArrowLeft className="h-4 w-4" />
              Projects
            </Button>
          </Link>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline" className="font-mono text-xs">
                {project.code}
              </Badge>
              <h1 className="text-xl font-semibold tracking-tight">{project.name}</h1>
              <ProjectStatusBadge status={project.status} />
              <PriorityBadge priority={project.priority} />
            </div>
            <p className="text-xs text-muted-foreground">
              Department:{' '}
              <Link
                to={`/departments/${project.departmentId}`}
                className="font-medium text-primary underline underline-offset-2 hover:text-primary/80"
              >
                {project.departmentName ?? project.departmentCode}
              </Link>{' '}
              · Owner: {project.ownerName ?? 'Owner'} · Version v{project.version}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {canUpdate && project.status !== 'ARCHIVED' && (
            <Button type="button" variant="outline" size="sm" onClick={openEditModal}>
              <Edit3 className="h-4 w-4" aria-hidden="true" />
              Edit Project
            </Button>
          )}
          {canArchive && project.status !== 'ARCHIVED' && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-rose-700 hover:text-rose-800 dark:text-rose-400 dark:hover:text-rose-300"
              disabled={archiveMutation.isPending}
              onClick={() => archiveMutation.mutate()}
            >
              <Archive className="h-4 w-4" aria-hidden="true" />
              Archive
            </Button>
          )}
        </div>
      </div>

      {archiveMutation.isError && <ErrorBanner error={archiveMutation.error} />}

      {/* Integrated 5-Tab Workspace Navigation */}
      <div
        className="flex flex-wrap gap-2 border-b border-border pb-2"
        role="tablist"
        aria-label="Project workspace sections"
      >
        {(['overview', 'tasks', 'members', 'files', 'activity'] as const).map((t, index, tabs) => (
          <Button
            key={t}
            id={`project-tab-${t}`}
            type="button"
            role="tab"
            aria-selected={tab === t}
            aria-controls={`project-tabpanel-${t}`}
            tabIndex={tab === t ? 0 : -1}
            variant={tab === t ? 'default' : 'ghost'}
            size="sm"
            className="capitalize"
            onClick={() => setTab(t)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight') {
                e.preventDefault();
                const next = tabs[(index + 1) % tabs.length]!;
                setTab(next);
                document.getElementById(`project-tab-${next}`)?.focus();
              } else if (e.key === 'ArrowLeft') {
                e.preventDefault();
                const prev = tabs[(index - 1 + tabs.length) % tabs.length]!;
                setTab(prev);
                document.getElementById(`project-tab-${prev}`)?.focus();
              }
            }}
          >
            {t}
          </Button>
        ))}
      </div>

      {/* TAB 1: Overview */}
      {tab === 'overview' && (
        <div
          id="project-tabpanel-overview"
          role="tabpanel"
          aria-labelledby="project-tab-overview"
          className="grid gap-6 lg:grid-cols-3"
        >
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle className="text-base">Project Charter & Details</CardTitle>
              <CardDescription>{project.summary || 'No summary specified.'}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              <p className="whitespace-pre-wrap text-muted-foreground">
                {project.description || 'No extended description provided.'}
              </p>
              <div className="grid gap-3 border-t border-border pt-4 text-xs sm:grid-cols-3">
                <div>
                  <span className="text-muted-foreground">Manager</span>
                  <p className="font-medium">{project.managerName ?? 'Unassigned'}</p>
                </div>
                <div>
                  <span className="text-muted-foreground">Start Date</span>
                  <p className="font-medium">
                    {project.startDate ? new Date(project.startDate).toLocaleDateString() : 'Not set'}
                  </p>
                </div>
                <div>
                  <span className="text-muted-foreground">Due Date</span>
                  <p className="font-medium">
                    {project.dueDate ? new Date(project.dueDate).toLocaleDateString() : 'Not set'}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Task Progress</CardTitle>
              <CardDescription>
                Calculated strictly as DONE / non-cancelled tasks
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 text-xs">
              <div>
                <div className="flex items-center justify-between text-sm font-semibold">
                  <span>Completion</span>
                  <span>{stats?.progressPercent ?? 0}%</span>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full bg-primary transition-all"
                    style={{ width: `${stats?.progressPercent ?? 0}%` }}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-md border border-border p-2">
                  <span className="text-muted-foreground">Total Tasks</span>
                  <p className="text-base font-bold">{stats?.totalTasks ?? 0}</p>
                </div>
                <div className="rounded-md border border-border p-2">
                  <span className="text-muted-foreground">Completed</span>
                  <p className="text-base font-bold">{stats?.completedTasks ?? 0}</p>
                </div>
                <div className="rounded-md border border-border p-2">
                  <span className="text-muted-foreground">Open</span>
                  <p className="text-base font-bold">{stats?.openTasks ?? 0}</p>
                </div>
                <div className="rounded-md border border-border p-2">
                  <span className="text-muted-foreground">Overdue</span>
                  <p className="text-base font-bold text-rose-700 dark:text-rose-400">{stats?.overdueTasks ?? 0}</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 2: Tasks */}
      {tab === 'tasks' && (
        <div id="project-tabpanel-tasks" role="tabpanel" aria-labelledby="project-tab-tasks">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-4">
            <div>
              <CardTitle className="text-base">Project Business Tasks</CardTitle>
              <CardDescription>Human-managed operational tasks scoped to {project.code}</CardDescription>
            </div>
            {canCreateTask && project.status !== 'ARCHIVED' && (
              <Button type="button" size="sm" onClick={() => setNewTaskOpen(true)}>
                <Plus className="h-4 w-4" />
                Add Task
              </Button>
            )}
          </CardHeader>
          <CardContent className="space-y-4">
            {tasksQuery.isError ? (
              <ErrorBanner error={tasksQuery.error} />
            ) : tasksQuery.isLoading ? (
              <LoadingCard label="Loading project tasks..." />
            ) : tasksQuery.data && tasksQuery.data.items.length === 0 ? (
              <EmptyState
                title="No tasks in this project yet"
                description="Create the first human-managed task for this project."
              />
            ) : (
              tasksQuery.data && (
                <>
                  <div className="divide-y divide-border">
                    {tasksQuery.data.items.map((task) => (
                      <div
                        key={task.id}
                        className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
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
                            Assignee: {task.assigneeName ?? 'Unassigned'} · Subtasks:{' '}
                            {task.subtaskCount ?? 0} · Comments: {task.commentCount ?? 0}
                          </p>
                        </div>
                        <Link to={`/tasks/${task.id}`}>
                          <Button type="button" variant="outline" size="sm">
                            Open Task
                          </Button>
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

      {/* TAB 3: Human Members */}
      {tab === 'members' && (
        <div
          id="project-tabpanel-members"
          role="tabpanel"
          aria-labelledby="project-tab-members"
          className="space-y-4"
        >
          {canManageMembers && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm">Add Active Human Team Member</CardTitle>
                <CardDescription>
                  Only active human user accounts can hold project roles (AI Agent profiles are
                  excluded).
                </CardDescription>
              </CardHeader>
              <CardContent>
                {addMemberMutation.isError && <ErrorBanner error={addMemberMutation.error} />}
                <form onSubmit={handleAddMember} className="mt-2 flex flex-wrap gap-3">
                  <select
                    aria-label="Select human user to add"
                    value={memberUserId}
                    onChange={(e) => setMemberUserId(e.target.value)}
                    className="h-9 min-w-[240px] flex-1 rounded-md border border-input bg-background px-3 text-sm"
                  >
                    <option value="">Choose human user...</option>
                    {usersQuery.data
                      ?.filter((u) => u.status === 'ACTIVE')
                      .map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.fullName} ({u.email})
                        </option>
                      ))}
                  </select>
                  <select
                    aria-label="Project role"
                    value={memberRole}
                    onChange={(e) => setMemberRole(e.target.value as ProjectMemberRole)}
                    className="h-9 rounded-md border border-input bg-background px-3 text-sm"
                  >
                    <option value="PROJECT_MANAGER">PROJECT_MANAGER</option>
                    <option value="CONTRIBUTOR">CONTRIBUTOR</option>
                    <option value="PROJECT_VIEWER">PROJECT_VIEWER</option>
                    <option value="PROJECT_OWNER">PROJECT_OWNER</option>
                  </select>
                  <Button type="submit" disabled={!memberUserId || addMemberMutation.isPending}>
                    <UserPlus className="h-4 w-4" />
                    Add Member
                  </Button>
                </form>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Project Team Members</CardTitle>
            </CardHeader>
            <CardContent>
              {removeMemberMutation.isError && <ErrorBanner error={removeMemberMutation.error} />}
              {membersQuery.isLoading ? (
                <LoadingCard label="Loading project members..." />
              ) : membersQuery.data && membersQuery.data.length > 0 ? (
                <div className="divide-y divide-border">
                  {membersQuery.data.map((m) => (
                    <div
                      key={m.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-xs"
                    >
                      <div>
                        <p className="text-sm font-medium">{m.userFullName}</p>
                        <p className="text-muted-foreground">{m.userEmail}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge variant="secondary">{m.role}</Badge>
                        {canManageMembers && m.userId !== project.ownerUserId && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="text-rose-700 hover:text-rose-800 dark:text-rose-400 dark:hover:text-rose-300"
                            disabled={removeMemberMutation.isPending}
                            onClick={() => removeMemberMutation.mutate(m.userId)}
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Remove
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyState
                  title="No members listed"
                  description="Add active human users to grant contributor or viewer access."
                />
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 4: Files */}
      {tab === 'files' && (
        <div id="project-tabpanel-files" role="tabpanel" aria-labelledby="project-tab-files">
          <FileAttachmentsPanel
            listPath={`/projects/${project.id}/files`}
            uploadPath={`/projects/${project.id}/files`}
            queryKey={['project', project.id, 'files']}
          />
        </div>
      )}

      {/* TAB 5: Activity */}
      {tab === 'activity' && (
        <div id="project-tabpanel-activity" role="tabpanel" aria-labelledby="project-tab-activity">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Project Activity Timeline</CardTitle>
          </CardHeader>
          <CardContent>
            {activityQuery.isLoading ? (
              <LoadingCard label="Loading project activity..." />
            ) : activityQuery.data && activityQuery.data.items.length > 0 ? (
              <div className="divide-y divide-border">
                {activityQuery.data.items.map((a) => (
                  <div key={a.id} className="py-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold">{a.summary}</span>
                      <span className="text-muted-foreground">
                        {new Date(a.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-muted-foreground">
                      <code className="font-mono">{a.eventType}</code> ·{' '}
                      {a.actorName ?? a.actorEmail ?? 'User'}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState
                title="No activity recorded yet"
                description="Project actions will appear chronologically here."
              />
            )}
          </CardContent>
        </Card>
        </div>
      )}

      {/* Edit Project Modal */}
      <ModalDialog
        open={editOpen}
        title={`Edit ${project.code}`}
        description={`Optimistic lock version: v${project.version}`}
        onClose={() => setEditOpen(false)}
      >
        <form onSubmit={handleEditSubmit} className="space-y-4">
          {updateMutation.isError && <ErrorBanner error={updateMutation.error} />}
          <div className="space-y-1.5">
            <label htmlFor="edit-proj-name" className="text-xs font-medium">
              Name
            </label>
            <Input
              id="edit-proj-name"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="edit-proj-summary" className="text-xs font-medium">
              Summary
            </label>
            <Input
              id="edit-proj-summary"
              value={editSummary}
              onChange={(e) => setEditSummary(e.target.value)}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="edit-proj-status" className="text-xs font-medium">
                Status
              </label>
              <select
                id="edit-proj-status"
                value={editStatus}
                onChange={(e) =>
                  setEditStatus(
                    e.target.value as 'DRAFT' | 'ACTIVE' | 'ON_HOLD' | 'COMPLETED'
                  )
                }
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="DRAFT">DRAFT</option>
                <option value="ACTIVE">ACTIVE</option>
                <option value="ON_HOLD">ON_HOLD</option>
                <option value="COMPLETED">COMPLETED</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="edit-proj-priority" className="text-xs font-medium">
                Priority
              </label>
              <select
                id="edit-proj-priority"
                value={editPriority}
                onChange={(e) => setEditPriority(e.target.value as ProjectPriority)}
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="LOW">LOW</option>
                <option value="NORMAL">NORMAL</option>
                <option value="HIGH">HIGH</option>
                <option value="URGENT">URGENT</option>
              </select>
            </div>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="edit-proj-desc" className="text-xs font-medium">
              Description
            </label>
            <textarea
              id="edit-proj-desc"
              rows={3}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              value={editDescription}
              onChange={(e) => setEditDescription(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setEditOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={updateMutation.isPending}>
              {updateMutation.isPending ? 'Saving...' : 'Save Changes'}
            </Button>
          </div>
        </form>
      </ModalDialog>

      {/* Quick Create Task Modal */}
      <ModalDialog
        open={newTaskOpen}
        title={`New Task in ${project.code}`}
        onClose={() => setNewTaskOpen(false)}
      >
        <form onSubmit={handleCreateTask} className="space-y-4">
          {createTaskMutation.isError && <ErrorBanner error={createTaskMutation.error} />}
          <div className="space-y-1.5">
            <label htmlFor="quick-task-title" className="text-xs font-medium">
              Task Title
            </label>
            <Input
              id="quick-task-title"
              placeholder="Prepare operational readiness checklist"
              value={taskTitle}
              onChange={(e) => setTaskTitle(e.target.value)}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="quick-task-prio" className="text-xs font-medium">
                Priority
              </label>
              <select
                id="quick-task-prio"
                value={taskPriority}
                onChange={(e) => setTaskPriority(e.target.value as TaskPriority)}
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="LOW">LOW</option>
                <option value="NORMAL">NORMAL</option>
                <option value="HIGH">HIGH</option>
                <option value="URGENT">URGENT</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="quick-task-due" className="text-xs font-medium">
                Due Date
              </label>
              <Input
                id="quick-task-due"
                type="date"
                value={taskDueDate}
                onChange={(e) => setTaskDueDate(e.target.value)}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="quick-task-assignee" className="text-xs font-medium">
              Human Assignee
            </label>
            <select
              id="quick-task-assignee"
              value={taskAssigneeId}
              onChange={(e) => setTaskAssigneeId(e.target.value)}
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
            <Button type="button" variant="outline" onClick={() => setNewTaskOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!taskTitle.trim() || createTaskMutation.isPending}>
              {createTaskMutation.isPending ? 'Creating...' : 'Create Task'}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
