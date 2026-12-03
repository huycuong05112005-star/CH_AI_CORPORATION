import { zodResolver } from '@hookform/resolvers/zod';
import {
  createDepartmentSchema,
  type CreateDepartmentDto,
  type DepartmentDto,
  updateDepartmentSchema,
  type UpdateDepartmentDto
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
import { Building2, Edit3, Plus, PowerOff, Search } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router';
import type { z } from 'zod';
import { apiFetch } from '../../shared/api-client.js';
import { useAuthStore } from '../../shared/auth-store.js';
import {
  EmptyState,
  ErrorBanner,
  LoadingCard,
  ModalDialog
} from '../../shared/components/StatePanels.js';

type CreateDeptFormInput = z.input<typeof createDepartmentSchema>;
type CreateDeptFormValues = CreateDepartmentDto;
type EditDeptFormValues = UpdateDepartmentDto;

export function DepartmentManagementPage() {
  const queryClient = useQueryClient();
  const canCreate = useAuthStore((s) => s.hasPermission('departments:create'));
  const canUpdate = useAuthStore((s) => s.hasPermission('departments:update'));
  const canManage = useAuthStore((s) => s.hasPermission('departments:manage'));

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'true' | 'false'>('all');
  const [createOpen, setCreateOpen] = useState(false);
  const [editingDept, setEditingDept] = useState<DepartmentDto | null>(null);
  const [deactivatingDept, setDeactivatingDept] = useState<DepartmentDto | null>(null);

  const queryParams = new URLSearchParams();
  if (search.trim()) queryParams.set('q', search.trim());
  if (statusFilter !== 'all') queryParams.set('isActive', statusFilter);

  const departmentsQuery = useQuery({
    queryKey: ['departments', search, statusFilter],
    queryFn: () => {
      const qs = queryParams.toString();
      return apiFetch<DepartmentDto[]>(`/departments${qs ? `?${qs}` : ''}`);
    }
  });

  const createForm = useForm<CreateDeptFormInput, unknown, CreateDeptFormValues>({
    resolver: zodResolver(createDepartmentSchema),
    defaultValues: {
      code: '',
      name: '',
      description: '',
      floorNumber: 9,
      displayOrder: 9
    }
  });

  const editForm = useForm<EditDeptFormValues>({
    resolver: zodResolver(updateDepartmentSchema)
  });

  const createMutation = useMutation({
    mutationFn: (values: CreateDeptFormValues) =>
      apiFetch<DepartmentDto>('/departments', {
        method: 'POST',
        body: JSON.stringify({
          ...values,
          description: values.description || null
        } satisfies CreateDepartmentDto)
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['departments'] });
      setCreateOpen(false);
      createForm.reset();
    }
  });

  const editMutation = useMutation({
    mutationFn: ({ id, values }: { id: string; values: EditDeptFormValues }) =>
      apiFetch<DepartmentDto>(`/departments/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          ...values,
          description: values.description || null
        } satisfies UpdateDepartmentDto)
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['departments'] });
      setEditingDept(null);
    }
  });

  const deactivateMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch<DepartmentDto>(`/departments/${id}/deactivate`, {
        method: 'POST'
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['departments'] });
      setDeactivatingDept(null);
    }
  });

  const openEdit = (dept: DepartmentDto) => {
    editForm.reset({
      name: dept.name,
      description: dept.description ?? '',
      floorNumber: dept.floorNumber,
      displayOrder: dept.displayOrder,
      isActive: dept.isActive
    });
    setEditingDept(dept);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Departments</h1>
          <p className="text-sm text-muted-foreground">
            Manage corporate departments, building floor assignments, and operational status.
          </p>
        </div>
        {canCreate && (
          <Button type="button" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            New Department
          </Button>
        )}
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="flex flex-wrap items-center gap-3 p-4">
          <div className="relative min-w-[220px] flex-1">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              aria-label="Search departments"
              placeholder="Search by code, name, or description..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-8"
            />
          </div>
          <select
            aria-label="Filter department status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | 'true' | 'false')}
            className="h-9 rounded-md border border-input bg-background px-3 text-sm"
          >
            <option value="all">All Statuses</option>
            <option value="true">Active Only</option>
            <option value="false">Inactive Only</option>
          </select>
        </CardContent>
      </Card>

      {departmentsQuery.isError && (
        <ErrorBanner error={departmentsQuery.error} title="Failed to Load Departments" />
      )}

      {departmentsQuery.isLoading ? (
        <LoadingCard label="Loading departments..." />
      ) : departmentsQuery.data && departmentsQuery.data.length === 0 ? (
        <EmptyState
          title="No matching departments"
          description="Try clearing your search or create a new configurable department."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {departmentsQuery.data?.map((dept) => (
            <Card key={dept.id}>
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <Badge variant="outline" className="font-mono text-xs">
                        Floor {dept.floorNumber}
                      </Badge>
                      <Badge variant="secondary" className="font-mono text-xs">
                        {dept.code}
                      </Badge>
                    </div>
                    <CardTitle className="mt-2 text-base">
                      <Link to={`/departments/${dept.id}`} className="hover:underline">
                        {dept.name}
                      </Link>
                    </CardTitle>
                  </div>
                  <Badge variant={dept.isActive ? 'success' : 'destructive'}>
                    {dept.isActive ? 'Active' : 'Inactive'}
                  </Badge>
                </div>
                <CardDescription className="line-clamp-2">
                  {dept.description || 'No department description provided.'}
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Building2 className="h-3.5 w-3.5" />
                  {dept.agentCount ?? 0} registered AI employees
                </span>
                <div className="flex items-center gap-2">
                  <Link to={`/departments/${dept.id}`}>
                    <Button type="button" variant="outline" size="sm">
                      Details
                    </Button>
                  </Link>
                  {canUpdate && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => openEdit(dept)}
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      Edit
                    </Button>
                  )}
                  {canManage && dept.isActive && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="text-rose-600 hover:text-rose-700"
                      onClick={() => setDeactivatingDept(dept)}
                    >
                      <PowerOff className="h-3.5 w-3.5" />
                      Deactivate
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Create Department Modal */}
      <ModalDialog
        open={createOpen}
        title="Create Department"
        description="Register a new configurable department inside the organization."
        onClose={() => setCreateOpen(false)}
      >
        <form
          onSubmit={(e) =>
            void createForm.handleSubmit((values) => createMutation.mutate(values))(e)
          }
          className="space-y-4"
        >
          {createMutation.isError && <ErrorBanner error={createMutation.error} />}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="create-dept-code" className="text-xs font-medium">
                Department Code
              </label>
              <Input
                id="create-dept-code"
                placeholder="LEGAL_COMPLIANCE"
                {...createForm.register('code')}
              />
              {createForm.formState.errors.code && (
                <p className="text-xs text-rose-600">
                  {createForm.formState.errors.code.message}
                </p>
              )}
            </div>
            <div className="space-y-1.5">
              <label htmlFor="create-dept-floor" className="text-xs font-medium">
                Floor Number
              </label>
              <Input
                id="create-dept-floor"
                type="number"
                min={1}
                max={50}
                {...createForm.register('floorNumber', { valueAsNumber: true })}
              />
              {createForm.formState.errors.floorNumber && (
                <p className="text-xs text-rose-600">
                  {createForm.formState.errors.floorNumber.message}
                </p>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="create-dept-name" className="text-xs font-medium">
              Department Name
            </label>
            <Input
              id="create-dept-name"
              placeholder="Legal & Compliance"
              {...createForm.register('name')}
            />
            {createForm.formState.errors.name && (
              <p className="text-xs text-rose-600">
                {createForm.formState.errors.name.message}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="create-dept-desc" className="text-xs font-medium">
              Description
            </label>
            <textarea
              id="create-dept-desc"
              rows={3}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              {...createForm.register('description')}
            />
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={createMutation.isPending}>
              {createMutation.isPending ? 'Creating...' : 'Create Department'}
            </Button>
          </div>
        </form>
      </ModalDialog>

      {/* Edit Department Modal */}
      <ModalDialog
        open={Boolean(editingDept)}
        title={`Edit ${editingDept?.name ?? 'Department'}`}
        onClose={() => setEditingDept(null)}
      >
        {editingDept && (
          <form
            onSubmit={(e) =>
              void editForm.handleSubmit((values) =>
                editMutation.mutate({ id: editingDept.id, values })
              )(e)
            }
            className="space-y-4"
          >
            {editMutation.isError && <ErrorBanner error={editMutation.error} />}
            <div className="space-y-1.5">
              <label htmlFor="edit-dept-name" className="text-xs font-medium">
                Department Name
              </label>
              <Input id="edit-dept-name" {...editForm.register('name')} />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="edit-dept-floor" className="text-xs font-medium">
                  Floor Number
                </label>
                <Input
                  id="edit-dept-floor"
                  type="number"
                  {...editForm.register('floorNumber', { valueAsNumber: true })}
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="edit-dept-order" className="text-xs font-medium">
                  Display Order
                </label>
                <Input
                  id="edit-dept-order"
                  type="number"
                  {...editForm.register('displayOrder', { valueAsNumber: true })}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="edit-dept-desc" className="text-xs font-medium">
                Description
              </label>
              <textarea
                id="edit-dept-desc"
                rows={3}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                {...editForm.register('description')}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setEditingDept(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={editMutation.isPending}>
                {editMutation.isPending ? 'Saving...' : 'Save Changes'}
              </Button>
            </div>
          </form>
        )}
      </ModalDialog>

      {/* Deactivate Confirmation Modal */}
      <ModalDialog
        open={Boolean(deactivatingDept)}
        title="Confirm Department Deactivation"
        description="Deactivation preserves historical data and audit records while marking the department inactive."
        onClose={() => setDeactivatingDept(null)}
      >
        {deactivatingDept && (
          <div className="space-y-4">
            {deactivateMutation.isError && <ErrorBanner error={deactivateMutation.error} />}
            <p className="text-sm">
              Deactivate <strong>{deactivatingDept.name}</strong> ({deactivatingDept.code})?
            </p>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setDeactivatingDept(null)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={deactivateMutation.isPending}
                onClick={() => deactivateMutation.mutate(deactivatingDept.id)}
              >
                {deactivateMutation.isPending ? 'Deactivating...' : 'Confirm Deactivate'}
              </Button>
            </div>
          </div>
        )}
      </ModalDialog>
    </div>
  );
}
