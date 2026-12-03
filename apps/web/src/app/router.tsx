import { lazy, Suspense } from 'react';
import { createBrowserRouter, Navigate, Outlet, useLocation } from 'react-router';
import { ActivityFeedPage } from '../features/activity/ActivityFeedPage.js';
import { AuditLogsPage } from '../features/audit/AuditLogsPage.js';
import { LoginPage } from '../features/auth/LoginPage.js';
import { ExecutiveDashboardPage } from '../features/dashboard/ExecutiveDashboardPage.js';
import { DepartmentDetailsPage } from '../features/departments/DepartmentDetailsPage.js';
import { DepartmentManagementPage } from '../features/departments/DepartmentManagementPage.js';
import { OrganizationSettingsPage } from '../features/organization/OrganizationSettingsPage.js';
import { UserPreferencesPage } from '../features/preferences/UserPreferencesPage.js';
import { CreateProjectPage } from '../features/projects/CreateProjectPage.js';
import { ProjectDetailPage } from '../features/projects/ProjectDetailPage.js';
import { ProjectsListPage } from '../features/projects/ProjectsListPage.js';
import { SystemStatusPage } from '../features/system-status/SystemStatusPage.js';
import { TaskDetailPage } from '../features/tasks/TaskDetailPage.js';
import { TasksWorkspacePage } from '../features/tasks/TasksWorkspacePage.js';
import { AgentDetailsPage } from '../features/workforce/AgentDetailsPage.js';
import { WorkforceRegistryPage } from '../features/workforce/WorkforceRegistryPage.js';
import { useAuthStore } from '../shared/auth-store.js';
import { LoadingCard } from '../shared/components/StatePanels.js';
import { AppShell } from './AppShell.js';

const LazyHeadquartersPage = lazy(() =>
  import('../features/virtual-headquarters/components/HeadquartersPage.js').then((module) => ({
    default: module.HeadquartersPage
  }))
);

export function ProtectedRoute() {
  const status = useAuthStore((s) => s.status);
  const location = useLocation();

  if (status === 'initializing') {
    return <LoadingCard label="Verifying authenticated session..." />;
  }

  if (status !== 'authenticated') {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: `${location.pathname}${location.search}` }}
      />
    );
  }

  return <Outlet />;
}

export const appRouter = createBrowserRouter([
  {
    path: '/',
    element: <AppShell />,
    children: [
      {
        path: 'login',
        element: <LoginPage />
      },
      {
        path: 'system-status',
        element: <SystemStatusPage />
      },
      {
        element: <ProtectedRoute />,
        children: [
          {
            index: true,
            element: <ExecutiveDashboardPage />
          },
          {
            path: 'organization',
            element: <OrganizationSettingsPage />
          },
          {
            path: 'departments',
            element: <DepartmentManagementPage />
          },
          {
            path: 'departments/:id',
            element: <DepartmentDetailsPage />
          },
          {
            path: 'workforce',
            element: <WorkforceRegistryPage />
          },
          {
            path: 'workforce/:id',
            element: <AgentDetailsPage />
          },
          {
            path: 'projects',
            element: <ProjectsListPage />
          },
          {
            path: 'projects/new',
            element: <CreateProjectPage />
          },
          {
            path: 'projects/:id',
            element: <ProjectDetailPage />
          },
          {
            path: 'tasks',
            element: <TasksWorkspacePage />
          },
          {
            path: 'tasks/:id',
            element: <TaskDetailPage />
          },
          {
            path: 'activity',
            element: <ActivityFeedPage />
          },
          {
            path: 'audit',
            element: <AuditLogsPage />
          },
          {
            path: 'preferences',
            element: <UserPreferencesPage />
          },
          {
            path: 'hq',
            element: (
              <Suspense fallback={<LoadingCard label="Loading Virtual Headquarters..." />}>
                <LazyHeadquartersPage />
              </Suspense>
            )
          }
        ]
      }
    ]
  }
]);
