import type { UserPreferenceDto } from '@ch/contracts';
import { Badge, Button, cn, Input } from '@ch/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  Briefcase,
  Building,
  Building2,
  CheckSquare,
  Cpu,
  History,
  Layers,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  UserCircle2,
  X
} from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router';
import { NotificationBell } from '../features/notifications/NotificationBell.js';
import { ModeSwitcher } from '../features/virtual-headquarters/components/ModeSwitcher.js';
import { useHeadquartersStore } from '../features/virtual-headquarters/state/headquarters.store.js';
import { APP_CONFIG, apiFetch, hydrateAuthSession } from '../shared/api-client.js';
import { useAuthStore } from '../shared/auth-store.js';
import { ConnectionStatusIndicator } from '../shared/realtime/ConnectionStatusIndicator.js';
import { RealtimeSyncClient } from '../shared/realtime/realtime-sync-client.js';
import { useUiStore, type ThemePreference } from '../shared/ui-store.js';

interface NavItem {
  label: string;
  to: string;
  icon: typeof Activity;
  available: boolean;
  phaseLabel?: string;
}

const NAV_ITEMS: NavItem[] = [
  { label: 'Executive Dashboard', to: '/', icon: LayoutDashboard, available: true },
  { label: 'Projects', to: '/projects', icon: Briefcase, available: true },
  { label: 'Tasks', to: '/tasks', icon: CheckSquare, available: true },
  { label: 'Departments', to: '/departments', icon: Layers, available: true },
  { label: 'AI Workforce', to: '/workforce', icon: Cpu, available: true },
  { label: 'Activity', to: '/activity', icon: History, available: true },
  { label: 'Organization', to: '/organization', icon: Building, available: true },
  { label: 'Security & Audit', to: '/audit', icon: ShieldCheck, available: true },
  { label: 'Preferences', to: '/preferences', icon: SlidersHorizontal, available: true },
  { label: 'System Status', to: '/system-status', icon: Activity, available: true },
  { label: 'Virtual HQ (3D)', to: '/hq', icon: Building2, available: true }
];

const THEME_CYCLE: Record<ThemePreference, ThemePreference> = {
  system: 'light',
  light: 'dark',
  dark: 'system'
};

function toApiTheme(theme: ThemePreference): UserPreferenceDto['theme'] {
  if (theme === 'light') return 'LIGHT';
  if (theme === 'dark') return 'DARK';
  return 'SYSTEM';
}

function toUiTheme(theme: UserPreferenceDto['theme']): ThemePreference {
  if (theme === 'LIGHT') return 'light';
  if (theme === 'DARK') return 'dark';
  return 'system';
}

export function AppShell() {
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { status: authStatus, user, clearSession } = useAuthStore();
  const [globalSearch, setGlobalSearch] = useState('');
  const startupRedirectDoneRef = useRef(false);
  const realtimeClientRef = useRef<RealtimeSyncClient | null>(null);
  const setWorkspaceContext = useHeadquartersStore((s) => s.setWorkspaceContext);
  const {
    theme,
    setTheme,
    sidebarCollapsed,
    setSidebarCollapsed,
    toggleSidebar,
    mobileMenuOpen,
    setMobileMenuOpen
  } = useUiStore();

  useEffect(() => {
    void hydrateAuthSession();
  }, []);

  useEffect(() => {
    if (!realtimeClientRef.current) {
      realtimeClientRef.current = new RealtimeSyncClient(queryClient);
    }
    const client = realtimeClientRef.current;

    if (authStatus === 'authenticated' && user?.organizationId && user.id) {
      client.start(user.organizationId, user.id);
    } else {
      client.stop();
    }

    return () => {
      client.stop();
    };
  }, [authStatus, queryClient, user?.id, user?.organizationId]);

  const prefsQuery = useQuery({
    queryKey: ['user-preferences'],
    queryFn: () => apiFetch<UserPreferenceDto>('/users/me/preferences'),
    enabled: authStatus === 'authenticated'
  });

  useEffect(() => {
    if (authStatus !== 'authenticated') {
      startupRedirectDoneRef.current = false;
    }
  }, [authStatus]);

  useEffect(() => {
    if (prefsQuery.data) {
      setTheme(toUiTheme(prefsQuery.data.theme));
      setSidebarCollapsed(prefsQuery.data.sidebarCollapsed);

      if (
        !startupRedirectDoneRef.current &&
        location.pathname === '/' &&
        prefsQuery.data.defaultStartupMode === 'VIRTUAL_HQ'
      ) {
        startupRedirectDoneRef.current = true;
        void navigate('/hq', { replace: true });
        return;
      }
      startupRedirectDoneRef.current = true;
    }
  }, [location.pathname, navigate, prefsQuery.data, setSidebarCollapsed, setTheme]);

  useEffect(() => {
    if (authStatus !== 'authenticated') return;
    const { pathname, search } = location;
    if (pathname.startsWith('/hq') || pathname.startsWith('/login')) {
      return;
    }
    const fullPath = `${pathname}${search}`;
    const deptMatch = pathname.match(/^\/departments\/([0-9a-f-]+)$/i);
    const projectMatch = pathname.match(/^\/projects\/([0-9a-f-]+)$/i);
    const taskMatch = pathname.match(/^\/tasks\/([0-9a-f-]+)$/i);
    const agentMatch = pathname.match(/^\/workforce\/([0-9a-f-]+)$/i);

    setWorkspaceContext({
      path: fullPath,
      ...(deptMatch?.[1] ? { departmentId: deptMatch[1] } : {}),
      ...(projectMatch?.[1] ? { projectId: projectMatch[1] } : {}),
      ...(taskMatch?.[1] ? { taskId: taskMatch[1] } : {}),
      ...(agentMatch?.[1] ? { agentId: agentMatch[1] } : {})
    });
  }, [authStatus, location, setWorkspaceContext]);

  const nextTheme = THEME_CYCLE[theme];

  const handleThemeCycle = () => {
    setTheme(nextTheme);
    if (authStatus === 'authenticated') {
      void apiFetch<UserPreferenceDto>('/users/me/preferences', {
        method: 'PATCH',
        body: JSON.stringify({ theme: toApiTheme(nextTheme) })
      })
        .then((updated) => {
          queryClient.setQueryData(['user-preferences'], updated);
        })
        .catch(() => undefined);
    }
  };

  const handleSidebarToggle = () => {
    const nextCollapsed = !sidebarCollapsed;
    toggleSidebar();
    if (authStatus === 'authenticated') {
      void apiFetch<UserPreferenceDto>('/users/me/preferences', {
        method: 'PATCH',
        body: JSON.stringify({ sidebarCollapsed: nextCollapsed })
      })
        .then((updated) => {
          queryClient.setQueryData(['user-preferences'], updated);
        })
        .catch(() => undefined);
    }
  };

  const handleLogout = async () => {
    try {
      await apiFetch<{ loggedOut: boolean }>('/auth/logout', { method: 'POST' });
    } catch {
      // Clear local memory even if refresh cookie already expired
    } finally {
      clearSession();
      queryClient.clear();
      void navigate('/login', { replace: true });
    }
  };

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileMenuOpen, setMobileMenuOpen]);

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-xs focus:font-medium focus:text-primary-foreground focus:outline-none focus:ring-2 focus:ring-ring"
      >
        Skip to main content
      </a>
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          'hidden border-r border-border bg-card transition-all duration-150 md:flex md:flex-col',
          sidebarCollapsed ? 'w-16' : 'w-64'
        )}
      >
        <div className="flex h-14 items-center justify-between border-b border-border px-3">
          <div className="flex items-center gap-2.5 overflow-hidden">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary text-xs font-bold text-primary-foreground">
              CH
            </div>
            {!sidebarCollapsed && (
              <div className="truncate">
                <p className="truncate text-sm font-semibold tracking-tight">
                  {APP_CONFIG.appName}
                </p>
                <p className="text-[11px] text-muted-foreground">Enterprise Workspace</p>
              </div>
            )}
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={handleSidebarToggle}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </Button>
        </div>

        <nav className="flex-1 space-y-1 p-2" aria-label="Primary Navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active =
              item.to === '/'
                ? location.pathname === '/'
                : location.pathname.startsWith(item.to);

            if (!item.available) {
              return (
                <div
                  key={item.to}
                  aria-disabled="true"
                  className="flex cursor-not-allowed items-center justify-between rounded-md px-2.5 py-2 text-sm text-muted-foreground opacity-65"
                  title={`${item.label} (${item.phaseLabel ?? 'Coming soon'})`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Icon className="h-4 w-4 shrink-0" />
                    {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                  </span>
                  {!sidebarCollapsed && item.phaseLabel && (
                    <Badge variant="outline" className="text-[10px]">
                      {item.phaseLabel}
                    </Badge>
                  )}
                </div>
              );
            }

            return (
              <Link
                key={item.to}
                to={item.to}
                className={cn(
                  'flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition-colors',
                  active
                    ? 'bg-primary text-primary-foreground'
                    : 'text-foreground hover:bg-accent'
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
              </Link>
            );
          })}
        </nav>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 flex md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile Navigation"
        >
          <div
            aria-hidden="true"
            className="fixed inset-0 bg-black/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 flex w-64 flex-col bg-card p-3 shadow-lg">
            <div className="mb-4 flex items-center justify-between border-b border-border pb-3">
              <span className="text-sm font-semibold">{APP_CONFIG.appName}</span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Close navigation menu"
                onClick={() => setMobileMenuOpen(false)}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
            <nav className="space-y-1" aria-label="Mobile Navigation">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active =
                  item.to === '/'
                    ? location.pathname === '/'
                    : location.pathname.startsWith(item.to);
                if (!item.available) {
                  return (
                    <div
                      key={item.to}
                      aria-disabled="true"
                      className="flex items-center justify-between rounded-md px-2.5 py-2 text-sm text-muted-foreground opacity-65"
                    >
                      <span className="flex items-center gap-2">
                        <Icon className="h-4 w-4" />
                        {item.label}
                      </span>
                      {item.phaseLabel && (
                        <Badge variant="outline" className="text-[10px]">
                          {item.phaseLabel}
                        </Badge>
                      )}
                    </div>
                  );
                }
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    onClick={() => setMobileMenuOpen(false)}
                    className={cn(
                      'flex items-center gap-2 rounded-md px-2.5 py-2 text-sm font-medium',
                      active
                        ? 'bg-primary text-primary-foreground'
                        : 'text-foreground hover:bg-accent'
                    )}
                  >
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center justify-between border-b border-border bg-card px-4">
          <div className="flex items-center gap-3">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="md:hidden"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
            >
              <Menu className="h-5 w-5" />
            </Button>
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold">
                {location.pathname.startsWith('/hq')
                  ? 'Virtual Headquarters'
                  : 'Enterprise Workspace'}
              </span>
              <Badge variant="secondary">Phase 1.5</Badge>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <ModeSwitcher />
            <ConnectionStatusIndicator />
            {authStatus === 'authenticated' && (
              <form
                onSubmit={(e: FormEvent) => {
                  e.preventDefault();
                  const term = globalSearch.trim();
                  if (term) {
                    void navigate(`/tasks?q=${encodeURIComponent(term)}`);
                  }
                }}
                className="relative hidden lg:block"
              >
                <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  aria-label="Global workspace search"
                  placeholder="Search tasks..."
                  value={globalSearch}
                  onChange={(e) => setGlobalSearch(e.target.value)}
                  className="h-8 w-44 pl-8 text-xs"
                />
              </form>
            )}

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleThemeCycle}
              aria-label={`Switch theme: ${theme}`}
            >
              {theme === 'dark' ? (
                <Moon className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Sun className="h-4 w-4" aria-hidden="true" />
              )}
              <span className="hidden capitalize sm:inline">{theme}</span>
            </Button>

            <NotificationBell />

            {authStatus === 'authenticated' && user ? (
              <div className="flex items-center gap-2">
                <Link
                  to="/preferences"
                  className="hidden items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 text-xs hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex"
                >
                  <UserCircle2 className="h-4 w-4" aria-hidden="true" />
                  <span className="max-w-[140px] truncate font-medium">
                    {user.fullName}
                  </span>
                </Link>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-label="Sign out"
                  onClick={() => void handleLogout()}
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  <span className="hidden sm:inline">Sign Out</span>
                </Button>
              </div>
            ) : (
              <Link to="/login">
                <Button type="button" variant="default" size="sm" aria-label="Sign in">
                  <LogIn className="h-4 w-4" aria-hidden="true" />
                  <span className="hidden sm:inline">Sign In</span>
                </Button>
              </Link>
            )}
          </div>
        </header>

        <main id="main-content" tabIndex={-1} className="flex-1 p-4 focus:outline-none md:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
