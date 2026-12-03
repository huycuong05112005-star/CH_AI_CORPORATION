import type {
  ActivityEventDto,
  CreateTaskCommentDto,
  CreateTaskDto,
  ReopenTaskDto,
  TaskCommentDto,
  TaskDto,
  TaskPriority,
  TaskStatus,
  UpdateTaskDto,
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
  ArrowLeft,
  MessageSquare,
  Plus,
  RotateCcw,
  Save,
  Trash2
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import { apiFetch, apiFetchPaginated } from '../../shared/api-client.js';
import { useAuthStore } from '../../shared/auth-store.js';
import { FileAttachmentsPanel } from '../../shared/components/FileAttachmentsPanel.js';
import {
  EmptyState,
  ErrorBanner,
  LoadingCard,
  ModalDialog,
  PriorityBadge,
  TaskStatusBadge
} from '../../shared/components/StatePanels.js';

const NEXT_ALLOWED: Record<TaskStatus, TaskStatus[]> = {
  BACKLOG: ['TODO', 'CANCELLED'],
  TODO: ['IN_PROGRESS', 'CANCELLED'],
  IN_PROGRESS: ['BLOCKED', 'IN_REVIEW', 'DONE', 'CANCELLED'],
  BLOCKED: ['IN_PROGRESS', 'CANCELLED'],
  IN_REVIEW: ['IN_PROGRESS', 'DONE', 'CANCELLED'],
  DONE: [],
  CANCELLED: []
};

export function TaskDetailPage() {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const currentUser = useAuthStore((s) => s.user);
  const canUpdate = useAuthStore((s) => s.hasPermission('tasks:update'));
  const canAssign = useAuthStore((s) => s.hasPermission('tasks:assign'));
  const canComment = useAuthStore((s) => s.hasPermission('tasks:comment'));
  const canCreate = useAuthStore((s) => s.hasPermission('tasks:create'));

  const taskQuery = useQuery({
    queryKey: ['task', id],
    queryFn: () => apiFetch<TaskDto>(`/tasks/${id}`),
    enabled: Boolean(id)
  });

  const subtasksQuery = useQuery({
    queryKey: ['task', id, 'subtasks'],
    queryFn: () => apiFetchPaginated<TaskDto>(`/tasks?parentTaskId=${id}&limit=50`),
    enabled: Boolean(id)
  });

  const commentsQuery = useQuery({
    queryKey: ['task', id, 'comments'],
    queryFn: () => apiFetch<TaskCommentDto[]>(`/tasks/${id}/comments`),
    enabled: Boolean(id)
  });

  const activityQuery = useQuery({
    queryKey: ['task', id, 'activity'],
    queryFn: () => apiFetchPaginated<ActivityEventDto>(`/tasks/${id}/activity?limit=25`),
    enabled: Boolean(id)
  });

  const usersQuery = useQuery({
    queryKey: ['users', 'task-detail'],
    queryFn: () => apiFetch<UserListItem[]>('/users')
  });

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('NORMAL');
  const [assigneeUserId, setAssigneeUserId] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const [commentText, setCommentText] = useState('');
  const [subtaskTitle, setSubtaskTitle] = useState('');
  const [reopenOpen, setReopenOpen] = useState(false);
  const [reopenReason, setReopenReason] = useState('');

  useEffect(() => {
    if (taskQuery.data) {
      setTitle(taskQuery.data.title);
      setDescription(taskQuery.data.description ?? '');
      setPriority(taskQuery.data.priority);
      setAssigneeUserId(taskQuery.data.assigneeUserId ?? '');
      setDueDate(
        taskQuery.data.dueDate ? taskQuery.data.dueDate.slice(0, 10) : ''
      );
    }
  }, [taskQuery.data]);

  const invalidateAll = () => {
    void queryClient.invalidateQueries({ queryKey: ['task', id] });
    void queryClient.invalidateQueries({ queryKey: ['tasks'] });
    void queryClient.invalidateQueries({ queryKey: ['dashboard-overview'] });
  };

  const updateMutation = useMutation({
    mutationFn: (payload: UpdateTaskDto) =>
      apiFetch<TaskDto>(`/tasks/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload)
      }),
    onSuccess: () => {
      invalidateAll();
      setSavedNotice('Task saved.');
    }
  });

  const statusMutation = useMutation({
    mutationFn: ({ status, version }: { status: TaskStatus; version: number }) =>
      apiFetch<TaskDto>(`/tasks/${id}/status`, {
        method: 'POST',
        body: JSON.stringify({ status, version })
      }),
    onSuccess: invalidateAll
  });

  const reopenMutation = useMutation({
    mutationFn: (payload: ReopenTaskDto) =>
      apiFetch<TaskDto>(`/tasks/${id}/reopen`, {
        method: 'POST',
        body: JSON.stringify(payload)
      }),
    onSuccess: () => {
      invalidateAll();
      setReopenOpen(false);
      setReopenReason('');
    }
  });

  const createSubtaskMutation = useMutation({
    mutationFn: (payload: CreateTaskDto) =>
      apiFetch<TaskDto>('/tasks', {
        method: 'POST',
        body: JSON.stringify(payload)
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['task', id, 'subtasks'] });
      void queryClient.invalidateQueries({ queryKey: ['task', id, 'activity'] });
      setSubtaskTitle('');
    }
  });

  const addCommentMutation = useMutation({
    mutationFn: (payload: CreateTaskCommentDto) =>
      apiFetch<TaskCommentDto>(`/tasks/${id}/comments`, {
        method: 'POST',
        body: JSON.stringify(payload)
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['task', id, 'comments'] });
      void queryClient.invalidateQueries({ queryKey: ['task', id, 'activity'] });
      setCommentText('');
    }
  });

  const deleteCommentMutation = useMutation({
    mutationFn: (commentId: string) =>
      apiFetch<{ deleted: boolean }>(`/tasks/${id}/comments/${commentId}`, {
        method: 'DELETE'
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['task', id, 'comments'] });
    }
  });

  if (taskQuery.isLoading) return <LoadingCard label="Loading task details..." />;
  if (taskQuery.isError) return <ErrorBanner error={taskQuery.error} title="Task Load Error" />;

  const task = taskQuery.data;
  if (!task) return null;

  const allowedTransitions = NEXT_ALLOWED[task.status];

  const handleSave = (e: FormEvent) => {
    e.preventDefault();
    setSavedNotice(null);
    updateMutation.mutate({
      title: title.trim(),
      description: description.trim() || null,
      priority,
      ...(canAssign ? { assigneeUserId: assigneeUserId || null } : {}),
      dueDate: dueDate ? new Date(dueDate).toISOString() : null,
      version: task.version
    });
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link to="/tasks">
            <Button type="button" variant="outline" size="sm">
              <ArrowLeft className="h-4 w-4" />
              Tasks
            </Button>
          </Link>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline" className="font-mono text-xs">
                {task.code}
              </Badge>
              <TaskStatusBadge status={task.status} />
              <PriorityBadge priority={task.priority} />
              <Badge variant="secondary">v{task.version}</Badge>
            </div>
            <h1 className="mt-1 text-xl font-semibold tracking-tight">{task.title}</h1>
            <p className="text-xs text-muted-foreground">
              Project:{' '}
              <Link
                to={`/projects/${task.projectId}`}
                className="font-medium text-primary underline underline-offset-2 hover:text-primary/80"
              >
                {task.projectName ?? task.projectCode}
              </Link>{' '}
              · Department: {task.departmentName}
              {task.parentTaskId && (
                <>
                  {' '}
                  ·{' '}
                  <Link
                    to={`/tasks/${task.parentTaskId}`}
                    className="font-medium text-primary underline underline-offset-2 hover:text-primary/80"
                  >
                    View Parent Task
                  </Link>
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canUpdate &&
            allowedTransitions.map((nextStatus) => (
              <Button
                key={nextStatus}
                type="button"
                variant={nextStatus === 'DONE' ? 'default' : 'outline'}
                size="sm"
                disabled={statusMutation.isPending}
                onClick={() =>
                  statusMutation.mutate({ status: nextStatus, version: task.version })
                }
              >
                Move to {nextStatus}
              </Button>
            ))}
          {canUpdate && task.status === 'DONE' && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setReopenOpen(true)}
            >
              <RotateCcw className="h-4 w-4" />
              Reopen Task
            </Button>
          )}
        </div>
      </div>

      {statusMutation.isError && <ErrorBanner error={statusMutation.error} />}
      {updateMutation.isError && <ErrorBanner error={updateMutation.error} />}
      {savedNotice && (
        <div className="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-4 py-2 text-xs text-emerald-700 dark:text-emerald-300">
          {savedNotice}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {/* Edit Form */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Task Specification</CardTitle>
              <CardDescription>
                Human-managed task configuration (optimistic lock v{task.version})
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSave} className="space-y-4">
                <div className="space-y-1.5">
                  <label htmlFor="task-title-input" className="text-xs font-medium">
                    Title
                  </label>
                  <Input
                    id="task-title-input"
                    disabled={!canUpdate}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="task-desc-input" className="text-xs font-medium">
                    Description
                  </label>
                  <textarea
                    id="task-desc-input"
                    rows={3}
                    disabled={!canUpdate}
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                  />
                </div>
                <div className="grid gap-4 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <label htmlFor="task-prio-select" className="text-xs font-medium">
                      Priority
                    </label>
                    <select
                      id="task-prio-select"
                      disabled={!canUpdate}
                      value={priority}
                      onChange={(e) => setPriority(e.target.value as TaskPriority)}
                      className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                    >
                      <option value="LOW">LOW</option>
                      <option value="NORMAL">NORMAL</option>
                      <option value="HIGH">HIGH</option>
                      <option value="URGENT">URGENT</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="task-assignee-select" className="text-xs font-medium">
                      Human Assignee
                    </label>
                    <select
                      id="task-assignee-select"
                      disabled={!canUpdate || !canAssign}
                      value={assigneeUserId}
                      onChange={(e) => setAssigneeUserId(e.target.value)}
                      className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                    >
                      <option value="">Unassigned</option>
                      {usersQuery.data
                        ?.filter((u) => u.status === 'ACTIVE')
                        .map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.fullName}
                          </option>
                        ))}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="task-due-input" className="text-xs font-medium">
                      Due Date
                    </label>
                    <Input
                      id="task-due-input"
                      type="date"
                      disabled={!canUpdate}
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                    />
                  </div>
                </div>
                {canUpdate && (
                  <div className="flex justify-end">
                    <Button type="submit" disabled={updateMutation.isPending}>
                      <Save className="h-4 w-4" />
                      {updateMutation.isPending ? 'Saving...' : 'Save Task'}
                    </Button>
                  </div>
                )}
              </form>
            </CardContent>
          </Card>

          {/* Subtasks */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Subtasks</CardTitle>
              <CardDescription>Same-project child tasks (hierarchy max depth 5)</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {canCreate && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!subtaskTitle.trim()) return;
                    createSubtaskMutation.mutate({
                      projectId: task.projectId,
                      parentTaskId: task.id,
                      title: subtaskTitle.trim(),
                      priority: 'NORMAL'
                    });
                  }}
                  className="flex gap-2"
                >
                  <Input
                    aria-label="New subtask title"
                    placeholder="Add a subtask..."
                    value={subtaskTitle}
                    onChange={(e) => setSubtaskTitle(e.target.value)}
                  />
                  <Button
                    type="submit"
                    size="sm"
                    disabled={!subtaskTitle.trim() || createSubtaskMutation.isPending}
                  >
                    <Plus className="h-4 w-4" />
                    Add Subtask
                  </Button>
                </form>
              )}
              {createSubtaskMutation.isError && <ErrorBanner error={createSubtaskMutation.error} />}
              {subtasksQuery.data && subtasksQuery.data.items.length > 0 ? (
                <div className="divide-y divide-border">
                  {subtasksQuery.data.items.map((sub) => (
                    <div key={sub.id} className="flex items-center justify-between py-2 text-xs">
                      <div className="flex items-center gap-2">
                        <Badge variant="outline" className="font-mono">
                          {sub.code}
                        </Badge>
                        <Link to={`/tasks/${sub.id}`} className="font-medium hover:underline">
                          {sub.title}
                        </Link>
                      </div>
                      <TaskStatusBadge status={sub.status} />
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">No subtasks yet.</p>
              )}
            </CardContent>
          </Card>

          {/* Deliverables */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Task Attachments</CardTitle>
            </CardHeader>
            <CardContent>
              <FileAttachmentsPanel
                listPath={`/tasks/${task.id}/files`}
                uploadPath={`/tasks/${task.id}/files`}
                queryKey={['task', task.id, 'files']}
              />
            </CardContent>
          </Card>

          {/* Comments */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <MessageSquare className="h-4 w-4" />
                Comments
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {canComment && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!commentText.trim()) return;
                    addCommentMutation.mutate({ content: commentText.trim() });
                  }}
                  className="space-y-2"
                >
                  {addCommentMutation.isError && <ErrorBanner error={addCommentMutation.error} />}
                  <textarea
                    aria-label="Task comment content"
                    rows={2}
                    placeholder="Share an update with the team..."
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                  />
                  <div className="flex justify-end">
                    <Button
                      type="submit"
                      size="sm"
                      disabled={!commentText.trim() || addCommentMutation.isPending}
                    >
                      Post Comment
                    </Button>
                  </div>
                </form>
              )}
              {commentsQuery.data && commentsQuery.data.length > 0 ? (
                <div className="space-y-3">
                  {commentsQuery.data.map((comment) => (
                    <div key={comment.id} className="rounded-md border border-border p-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold">
                          {comment.authorName} ({comment.authorEmail})
                        </span>
                        <div className="flex items-center gap-2 text-muted-foreground">
                          <span>{new Date(comment.createdAt).toLocaleString()}</span>
                          {currentUser?.id === comment.authorUserId && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label="Delete comment"
                              onClick={() => deleteCommentMutation.mutate(comment.id)}
                            >
                              <Trash2 className="h-3.5 w-3.5 text-rose-700 dark:text-rose-400" aria-hidden="true" />
                            </Button>
                          )}
                        </div>
                      </div>
                      <p className="mt-1.5 whitespace-pre-wrap text-sm">{comment.content}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyState
                  title="No comments yet"
                  description="Start collaboration by posting the first comment."
                />
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right Column: Task Activity Timeline */}
        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="text-base">Task Activity</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {activityQuery.data && activityQuery.data.items.length > 0 ? (
              activityQuery.data.items.map((a) => (
                <div key={a.id} className="rounded-md border border-border p-2.5 text-xs">
                  <p className="font-medium">{a.summary}</p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    {a.eventType} · {a.actorName ?? 'User'} ·{' '}
                    {new Date(a.createdAt).toLocaleString()}
                  </p>
                </div>
              ))
            ) : (
              <p className="text-xs text-muted-foreground">No task activity yet.</p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Reopen Completed Task Modal */}
      <ModalDialog
        open={reopenOpen}
        title={`Reopen ${task.code}`}
        description="Reopening a DONE task transitions it back to IN_PROGRESS and requires an audit reason."
        onClose={() => setReopenOpen(false)}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            reopenMutation.mutate({ reason: reopenReason.trim(), version: task.version });
          }}
          className="space-y-4"
        >
          {reopenMutation.isError && <ErrorBanner error={reopenMutation.error} />}
          <div className="space-y-1.5">
            <label htmlFor="reopen-reason-input" className="text-xs font-medium">
              Reopen Reason
            </label>
            <Input
              id="reopen-reason-input"
              placeholder="Reason for reopening..."
              value={reopenReason}
              onChange={(e) => setReopenReason(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setReopenOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={reopenReason.trim().length < 3 || reopenMutation.isPending}
            >
              Confirm Reopen
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
