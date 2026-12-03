import { zodResolver } from '@hookform/resolvers/zod';
import {
  type OrganizationDto,
  updateOrganizationSchema,
  type UpdateOrganizationDto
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
import { Save } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { apiFetch, getApiErrorMessage } from '../../shared/api-client.js';
import { useAuthStore } from '../../shared/auth-store.js';
import { ErrorBanner, LoadingCard } from '../../shared/components/StatePanels.js';

const organizationFormSchema = updateOrganizationSchema.extend({
  tagline: z.string().max(240).optional()
});
type OrganizationFormValues = z.infer<typeof organizationFormSchema>;

export function OrganizationSettingsPage() {
  const queryClient = useQueryClient();
  const canUpdate = useAuthStore((s) => s.hasPermission('organization:update'));
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const orgQuery = useQuery({
    queryKey: ['organization'],
    queryFn: () => apiFetch<OrganizationDto>('/organization')
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty }
  } = useForm<OrganizationFormValues>({
    resolver: zodResolver(organizationFormSchema)
  });

  useEffect(() => {
    if (orgQuery.data) {
      reset({
        name: orgQuery.data.name,
        description: orgQuery.data.description ?? '',
        timezone: orgQuery.data.timezone,
        locale: orgQuery.data.locale,
        status: orgQuery.data.status,
        tagline:
          typeof orgQuery.data.brandingConfig.tagline === 'string'
            ? orgQuery.data.brandingConfig.tagline
            : ''
      });
    }
  }, [orgQuery.data, reset]);

  const mutation = useMutation({
    mutationFn: (values: OrganizationFormValues) => {
      const payload: UpdateOrganizationDto = {
        name: values.name,
        description: values.description || null,
        timezone: values.timezone,
        locale: values.locale,
        status: values.status,
        brandingConfig: {
          ...(orgQuery.data?.brandingConfig ?? {}),
          tagline: values.tagline ?? ''
        }
      };
      return apiFetch<OrganizationDto>('/organization', {
        method: 'PATCH',
        body: JSON.stringify(payload)
      });
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(['organization'], updated);
      setSavedNotice('Organization settings saved to PostgreSQL.');
    }
  });

  if (orgQuery.isLoading) {
    return <LoadingCard label="Loading organization settings..." />;
  }

  if (orgQuery.isError) {
    return <ErrorBanner error={orgQuery.error} title="Unable to Load Organization" />;
  }

  const org = orgQuery.data;
  if (!org) return null;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Organization Settings</h1>
          <p className="text-sm text-muted-foreground">
            Configure corporate identity, regional settings, and workspace branding metadata.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="outline" className="font-mono">
            {org.code}
          </Badge>
          <Badge variant={org.status === 'ACTIVE' ? 'success' : 'secondary'}>
            {org.status}
          </Badge>
        </div>
      </div>

      {mutation.isError && (
        <ErrorBanner error={mutation.error} title="Failed to Save Organization" />
      )}

      {savedNotice && (
        <div className="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-700 dark:text-emerald-300">
          {savedNotice}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Corporate Profile</CardTitle>
          <CardDescription>
            Slug: <code className="font-mono">{org.slug}</code> · Last updated{' '}
            {new Date(org.updatedAt).toLocaleString()}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={(e) => {
              setSavedNotice(null);
              void handleSubmit((values) => mutation.mutate(values))(e);
            }}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <label htmlFor="org-name" className="text-xs font-medium">
                Organization Name
              </label>
              <Input id="org-name" disabled={!canUpdate} {...register('name')} />
              {errors.name && (
                <p className="text-xs text-rose-600">{errors.name.message}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="org-description" className="text-xs font-medium">
                Corporate Mission / Description
              </label>
              <textarea
                id="org-description"
                rows={3}
                disabled={!canUpdate}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                {...register('description')}
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="org-timezone" className="text-xs font-medium">
                  Timezone
                </label>
                <Input id="org-timezone" disabled={!canUpdate} {...register('timezone')} />
                {errors.timezone && (
                  <p className="text-xs text-rose-600">{errors.timezone.message}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="org-locale" className="text-xs font-medium">
                  Default Locale
                </label>
                <Input id="org-locale" disabled={!canUpdate} {...register('locale')} />
                {errors.locale && (
                  <p className="text-xs text-rose-600">{errors.locale.message}</p>
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="org-tagline" className="text-xs font-medium">
                Branding Tagline
              </label>
              <Input id="org-tagline" disabled={!canUpdate} {...register('tagline')} />
            </div>

            {canUpdate ? (
              <div className="flex justify-end pt-2">
                <Button type="submit" disabled={mutation.isPending || !isDirty}>
                  <Save className="h-4 w-4" />
                  {mutation.isPending ? 'Saving...' : 'Save Organization Settings'}
                </Button>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                Read-only view: updating organization configuration requires{' '}
                <code className="font-mono">organization:update</code>.
              </p>
            )}
          </form>
        </CardContent>
      </Card>

      {mutation.isError && (
        <p className="sr-only">{getApiErrorMessage(mutation.error)}</p>
      )}
    </div>
  );
}
