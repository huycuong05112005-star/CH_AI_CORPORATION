import type { UserPreferenceDto } from '@ch/contracts';
import { Button } from '@ch/ui';
import { useQueryClient } from '@tanstack/react-query';
import { Building2, LayoutGrid } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router';
import { apiFetch } from '../../../shared/api-client.js';
import { useAuthStore } from '../../../shared/auth-store.js';
import { useHeadquartersStore } from '../state/headquarters.store.js';

export function ModeSwitcher() {
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const authStatus = useAuthStore((s) => s.status);
  const {
    selectedDepartmentId,
    selectedFloorNumber,
    lastWorkspacePath,
    setWorkspaceContext
  } = useHeadquartersStore();

  if (authStatus !== 'authenticated') {
    return null;
  }

  const isHqActive = location.pathname.startsWith('/hq');

  const persistPreferredInterface = (preferredInterface: UserPreferenceDto['preferredInterface']) => {
    void apiFetch<UserPreferenceDto>('/users/me/preferences', {
      method: 'PATCH',
      body: JSON.stringify({ preferredInterface })
    })
      .then((updated) => {
        queryClient.setQueryData(['user-preferences'], updated);
      })
      .catch(() => undefined);
  };

  const handleEnterHq = () => {
    if (isHqActive) return;
    const currentPath = `${location.pathname}${location.search}`;
    const deptMatch = location.pathname.match(/^\/departments\/([0-9a-f-]+)$/i);
    const deptIdFromRoute = deptMatch?.[1] ?? selectedDepartmentId;
    setWorkspaceContext({
      path: currentPath,
      departmentId: deptIdFromRoute ?? null
    });

    persistPreferredInterface('VIRTUAL_HQ');

    const params = new URLSearchParams();
    if (deptIdFromRoute) params.set('departmentId', deptIdFromRoute);
    if (selectedFloorNumber !== null) params.set('floor', String(selectedFloorNumber));
    const qs = params.toString();
    void navigate(qs ? `/hq?${qs}` : '/hq');
  };

  const handleEnterWorkspace = () => {
    if (!isHqActive) return;
    persistPreferredInterface('ENTERPRISE_WORKSPACE');

    if (selectedDepartmentId) {
      void navigate(`/departments/${selectedDepartmentId}`);
      return;
    }
    const target =
      lastWorkspacePath && !lastWorkspacePath.startsWith('/hq') ? lastWorkspacePath : '/';
    void navigate(target);
  };

  return (
    <div
      role="group"
      aria-label="Operating Mode Switcher"
      className="flex items-center rounded-md border border-border bg-muted/40 p-0.5"
    >
      <Button
        type="button"
        variant={isHqActive ? 'default' : 'ghost'}
        size="sm"
        aria-pressed={isHqActive}
        aria-label="Virtual HQ mode"
        onClick={handleEnterHq}
        className="h-7 gap-1.5 px-2.5 text-xs"
      >
        <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
        <span className="hidden sm:inline">Virtual HQ</span>
      </Button>
      <Button
        type="button"
        variant={!isHqActive ? 'default' : 'ghost'}
        size="sm"
        aria-pressed={!isHqActive}
        aria-label="Workspace mode"
        onClick={handleEnterWorkspace}
        className="h-7 gap-1.5 px-2.5 text-xs"
      >
        <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
        <span className="hidden sm:inline">Workspace</span>
      </Button>
    </div>
  );
}
