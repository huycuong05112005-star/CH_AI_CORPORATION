import { Badge, Button, cn } from '@ch/ui';
import {
  Activity,
  Bell,
  Building2,
  Cpu,
  Layers,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  ShieldCheck,
  Sun,
  UserCircle2,
  X
} from 'lucide-react';
import { Link, Outlet, useLocation } from 'react-router';
import { APP_CONFIG } from '../shared/api-client.js';
import { useUiStore, type ThemePreference } from '../shared/ui-store.js';

interface NavItem {
  label: string;
  to: string;
  icon: typeof Activity;
  available: boolean;
  phaseLabel?: string;
}

const NAV_ITEMS: NavItem[] = [
  { label: 'System Status', to: '/', icon: Activity, available: true },
  { label: 'Departments', to: '/departments', icon: Layers, available: false, phaseLabel: 'Phase 1.2' },
  { label: 'AI Workforce', to: '/workforce', icon: Cpu, available: false, phaseLabel: 'Phase 1.2' },
  { label: 'Security & Audit', to: '/audit', icon: ShieldCheck, available: false, phaseLabel: 'Phase 1.2' },
  { label: 'Virtual HQ (3D)', to: '/hq', icon: Building2, available: false, phaseLabel: 'Phase 1.4' }
];

const THEME_CYCLE: Record<ThemePreference, ThemePreference> = {
  system: 'light',
  light: 'dark',
  dark: 'system'
};

export function AppShell() {
  const location = useLocation();
  const { theme, setTheme, sidebarCollapsed, toggleSidebar, mobileMenuOpen, setMobileMenuOpen } =
    useUiStore();

  const nextTheme = THEME_CYCLE[theme];

  return (
    <div className="flex min-h-screen bg-background text-foreground">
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
                <p className="text-[11px] text-muted-foreground">Foundation v0.1</p>
              </div>
            )}
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={toggleSidebar}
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
            const active = location.pathname === item.to;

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
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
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
            <nav className="space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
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
                    className="flex items-center gap-2 rounded-md bg-primary px-2.5 py-2 text-sm font-medium text-primary-foreground"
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
              <span className="text-sm font-semibold">Platform Foundation</span>
              <Badge variant="secondary">Phase 1.1</Badge>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setTheme(nextTheme)}
              aria-label={`Switch theme (current: ${theme})`}
            >
              {theme === 'dark' ? (
                <Moon className="h-4 w-4" />
              ) : (
                <Sun className="h-4 w-4" />
              )}
              <span className="hidden capitalize sm:inline">{theme}</span>
            </Button>

            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled
              title="Notifications available in Phase 1.5"
              aria-label="Notifications (coming soon)"
            >
              <Bell className="h-4 w-4" />
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled
              title="Authentication available in Phase 1.2"
            >
              <UserCircle2 className="h-4 w-4" />
              <span className="hidden sm:inline">Auth (Phase 1.2)</span>
            </Button>
          </div>
        </header>

        <main className="flex-1 p-4 md:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
