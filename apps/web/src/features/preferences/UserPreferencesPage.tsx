import type { UpdateUserPreferenceDto, UserPreferenceDto } from '@ch/contracts';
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
import { Save, SlidersHorizontal } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { apiFetch } from '../../shared/api-client.js';
import { ErrorBanner, LoadingCard } from '../../shared/components/StatePanels.js';
import { useUiStore, type ThemePreference } from '../../shared/ui-store.js';

function mapApiThemeToUi(theme: UserPreferenceDto['theme']): ThemePreference {
  if (theme === 'LIGHT') return 'light';
  if (theme === 'DARK') return 'dark';
  return 'system';
}

export function UserPreferencesPage() {
  const queryClient = useQueryClient();
  const setUiTheme = useUiStore((s) => s.setTheme);
  const setUiSidebarCollapsed = useUiStore((s) => s.setSidebarCollapsed);

  const prefsQuery = useQuery({
    queryKey: ['user-preferences'],
    queryFn: () => apiFetch<UserPreferenceDto>('/users/me/preferences')
  });

  const [theme, setTheme] = useState<UserPreferenceDto['theme']>('SYSTEM');
  const [preferredInterface, setPreferredInterface] =
    useState<UserPreferenceDto['preferredInterface']>('ENTERPRISE_WORKSPACE');
  const [defaultStartupMode, setDefaultStartupMode] =
    useState<UserPreferenceDto['defaultStartupMode']>('ENTERPRISE_WORKSPACE');
  const [locale, setLocale] = useState('en-US');
  const [timezone, setTimezone] = useState('UTC');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    if (prefsQuery.data) {
      setTheme(prefsQuery.data.theme);
      setPreferredInterface(prefsQuery.data.preferredInterface);
      setDefaultStartupMode(prefsQuery.data.defaultStartupMode);
      setLocale(prefsQuery.data.locale);
      setTimezone(prefsQuery.data.timezone);
      setSidebarCollapsed(prefsQuery.data.sidebarCollapsed);
    }
  }, [prefsQuery.data]);

  const mutation = useMutation({
    mutationFn: (payload: UpdateUserPreferenceDto) =>
      apiFetch<UserPreferenceDto>('/users/me/preferences', {
        method: 'PATCH',
        body: JSON.stringify(payload)
      }),
    onSuccess: (updated) => {
      queryClient.setQueryData(['user-preferences'], updated);
      setUiTheme(mapApiThemeToUi(updated.theme));
      setUiSidebarCollapsed(updated.sidebarCollapsed);
      setSavedNotice('Preferences persisted in PostgreSQL.');
    }
  });

  if (prefsQuery.isLoading) {
    return <LoadingCard label="Loading user preferences..." />;
  }

  if (prefsQuery.isError) {
    return <ErrorBanner error={prefsQuery.error} title="Unable to Load Preferences" />;
  }

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setSavedNotice(null);
    mutation.mutate({
      theme,
      preferredInterface,
      defaultStartupMode,
      locale: locale.trim(),
      timezone: timezone.trim(),
      sidebarCollapsed
    });
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">User Preferences</h1>
        <p className="text-sm text-muted-foreground">
          Configure workspace theme, preferred operating interface, localization, and layout.
        </p>
      </div>

      {mutation.isError && <ErrorBanner error={mutation.error} title="Save Failed" />}
      {savedNotice && (
        <div className="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-700 dark:text-emerald-300">
          {savedNotice}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <SlidersHorizontal className="h-4 w-4" />
            Workspace & Interface Settings
          </CardTitle>
          <CardDescription>
            Preferences are stored per organization user account and synced across sessions.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="pref-theme" className="text-xs font-medium">
                  Color Theme
                </label>
                <select
                  id="pref-theme"
                  value={theme}
                  onChange={(e) => setTheme(e.target.value as UserPreferenceDto['theme'])}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="SYSTEM">SYSTEM</option>
                  <option value="LIGHT">LIGHT</option>
                  <option value="DARK">DARK</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="pref-interface" className="text-xs font-medium">
                  Preferred Interface Mode
                </label>
                <select
                  id="pref-interface"
                  value={preferredInterface}
                  onChange={(e) =>
                    setPreferredInterface(
                      e.target.value as UserPreferenceDto['preferredInterface']
                    )
                  }
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="ENTERPRISE_WORKSPACE">ENTERPRISE_WORKSPACE</option>
                  <option value="VIRTUAL_HQ">VIRTUAL_HQ (Virtual Headquarters)</option>
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="pref-startup" className="text-xs font-medium">
                Default Startup Mode
              </label>
              <select
                id="pref-startup"
                value={defaultStartupMode}
                onChange={(e) =>
                  setDefaultStartupMode(
                    e.target.value as UserPreferenceDto['defaultStartupMode']
                  )
                }
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="ENTERPRISE_WORKSPACE">ENTERPRISE_WORKSPACE</option>
                <option value="VIRTUAL_HQ">VIRTUAL_HQ (Virtual Headquarters)</option>
              </select>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="pref-locale" className="text-xs font-medium">
                  Locale
                </label>
                <Input
                  id="pref-locale"
                  value={locale}
                  onChange={(e) => setLocale(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="pref-tz" className="text-xs font-medium">
                  Timezone
                </label>
                <Input
                  id="pref-tz"
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={sidebarCollapsed}
                onChange={(e) => setSidebarCollapsed(e.target.checked)}
                className="h-4 w-4 rounded border-input"
              />
              <span>Keep navigation sidebar collapsed by default</span>
            </label>

            <div className="flex justify-end pt-2">
              <Button type="submit" disabled={mutation.isPending}>
                <Save className="h-4 w-4" />
                {mutation.isPending ? 'Saving...' : 'Save Preferences'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
