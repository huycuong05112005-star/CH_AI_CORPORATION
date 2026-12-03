import { zodResolver } from '@hookform/resolvers/zod';
import {
  createProjectSchema,
  type CreateProjectDto,
  type DepartmentDto,
  type ProjectDto,
  type UserListItem
} from '@ch/contracts';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input
} from '@ch/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Save } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { apiFetch } from '../../shared/api-client.js';
import { ErrorBanner } from '../../shared/components/StatePanels.js';

export function CreateProjectPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const initialDeptId = searchParams.get('departmentId') ?? '';

  const departmentsQuery = useQuery({
    queryKey: ['departments', 'create-project'],
    queryFn: () => apiFetch<DepartmentDto[]>('/departments?isActive=true')
  });

  const usersQuery = useQuery({
    queryKey: ['users', 'create-project'],
    queryFn: () => apiFetch<UserListItem[]>('/users')
  });

  const {
    register,
    handleSubmit,
    formState: { errors }
  } = useForm<CreateProjectDto>({
    resolver: zodResolver(createProjectSchema),
    defaultValues: {
      code: '',
      name: '',
      summary: '',
      description: '',
      departmentId: initialDeptId,
      managerUserId: null,
      status: 'ACTIVE',
      priority: 'NORMAL',
      startDate: '',
      dueDate: ''
    }
  });

  const createMutation = useMutation({
    mutationFn: (values: CreateProjectDto) =>
      apiFetch<ProjectDto>('/projects', {
        method: 'POST',
        body: JSON.stringify({
          ...values,
          summary: values.summary || null,
          description: values.description || null,
          managerUserId: values.managerUserId || null,
          startDate: values.startDate ? new Date(values.startDate).toISOString() : null,
          dueDate: values.dueDate ? new Date(values.dueDate).toISOString() : null
        })
      }),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({ queryKey: ['projects'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard-overview'] });
      void navigate(`/projects/${created.id}`, { replace: true });
    }
  });

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex items-center gap-3">
        <Link to="/projects">
          <Button type="button" variant="outline" size="sm">
            <ArrowLeft className="h-4 w-4" />
            Back to Projects
          </Button>
        </Link>
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Create Project</h1>
          <p className="text-sm text-muted-foreground">
            Initialize a real department project and assign team governance.
          </p>
        </div>
      </div>

      {createMutation.isError && (
        <ErrorBanner error={createMutation.error} title="Unable to Create Project" />
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Project Charter</CardTitle>
          <CardDescription>
            Project creator is automatically enrolled as <code className="font-mono">PROJECT_OWNER</code>.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={(e) => void handleSubmit((values) => createMutation.mutate(values))(e)}
            className="space-y-4"
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="proj-code" className="text-xs font-medium">
                  Project Code
                </label>
                <Input
                  id="proj-code"
                  placeholder="PRJ_Q4_OPS"
                  aria-invalid={Boolean(errors.code)}
                  aria-describedby={errors.code ? 'proj-code-error' : undefined}
                  {...register('code')}
                />
                {errors.code && (
                  <p id="proj-code-error" className="text-xs text-rose-700 dark:text-rose-400">{errors.code.message}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="proj-dept" className="text-xs font-medium">
                  Department
                </label>
                <select
                  id="proj-dept"
                  aria-invalid={Boolean(errors.departmentId)}
                  aria-describedby={errors.departmentId ? 'proj-dept-error' : undefined}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  {...register('departmentId')}
                >
                  <option value="">Select a department...</option>
                  {departmentsQuery.data?.map((d) => (
                    <option key={d.id} value={d.id}>
                      Floor {d.floorNumber} — {d.name}
                    </option>
                  ))}
                </select>
                {errors.departmentId && (
                  <p id="proj-dept-error" className="text-xs text-rose-700 dark:text-rose-400">{errors.departmentId.message}</p>
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="proj-name" className="text-xs font-medium">
                Project Name
              </label>
              <Input
                id="proj-name"
                placeholder="Enterprise Operations Rollout"
                aria-invalid={Boolean(errors.name)}
                aria-describedby={errors.name ? 'proj-name-error' : undefined}
                {...register('name')}
              />
              {errors.name && (
                <p id="proj-name-error" className="text-xs text-rose-700 dark:text-rose-400">{errors.name.message}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="proj-summary" className="text-xs font-medium">
                Executive Summary
              </label>
              <Input
                id="proj-summary"
                placeholder="Concise objective summary..."
                {...register('summary')}
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="proj-desc" className="text-xs font-medium">
                Detailed Scope & Description
              </label>
              <textarea
                id="proj-desc"
                rows={4}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                {...register('description')}
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <label htmlFor="proj-status" className="text-xs font-medium">
                  Initial Status
                </label>
                <select
                  id="proj-status"
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                  {...register('status')}
                >
                  <option value="DRAFT">DRAFT</option>
                  <option value="ACTIVE">ACTIVE</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="proj-priority" className="text-xs font-medium">
                  Priority
                </label>
                <select
                  id="proj-priority"
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                  {...register('priority')}
                >
                  <option value="LOW">LOW</option>
                  <option value="NORMAL">NORMAL</option>
                  <option value="HIGH">HIGH</option>
                  <option value="URGENT">URGENT</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="proj-mgr" className="text-xs font-medium">
                  Human Project Manager
                </label>
                <select
                  id="proj-mgr"
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                  {...register('managerUserId')}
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
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="proj-start" className="text-xs font-medium">
                  Start Date
                </label>
                <Input id="proj-start" type="date" {...register('startDate')} />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="proj-due" className="text-xs font-medium">
                  Due Date
                </label>
                <Input id="proj-due" type="date" {...register('dueDate')} />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Link to="/projects">
                <Button type="button" variant="outline">
                  Cancel
                </Button>
              </Link>
              <Button type="submit" disabled={createMutation.isPending}>
                <Save className="h-4 w-4" />
                {createMutation.isPending ? 'Creating...' : 'Create Project'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
