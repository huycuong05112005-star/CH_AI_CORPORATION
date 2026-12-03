import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppShell } from '../src/app/AppShell.js';
import { QueryProvider } from '../src/app/QueryProvider.js';
import { ThemeProvider } from '../src/app/ThemeProvider.js';
import { ProtectedRoute } from '../src/app/router.js';
import { ExecutiveDashboardPage } from '../src/features/dashboard/ExecutiveDashboardPage.js';
import { ProjectsListPage } from '../src/features/projects/ProjectsListPage.js';
import { TasksWorkspacePage } from '../src/features/tasks/TasksWorkspacePage.js';
import { useAuthStore } from '../src/shared/auth-store.js';

const OWNER_USER = {
  id: '01950000-0000-7000-8000-000000000001',
  organizationId: '01950000-0000-7000-8000-000000000002',
  email: 'owner@corp.local',
  fullName: 'Corporate Owner',
  avatarUrl: null,
  status: 'ACTIVE' as const,
  roles: ['COMPANY_OWNER' as const],
  permissions: [
    'organization:read',
    'departments:read',
    'projects:read',
    'projects:create',
    'tasks:read',
    'tasks:create',
    'tasks:update',
    'tasks:assign',
    'tasks:comment',
    'activity:read',
    'files:read',
    'files:upload'
  ],
  departmentScopes: [],
  lastLoginAt: null
};

function renderWorkspace(initialPath: string) {
  useAuthStore.setState({
    status: 'authenticated',
    accessToken: 'test-token',
    user: OWNER_USER
  });

  const router = createMemoryRouter(
    [
      {
        path: '/',
        element: <AppShell />,
        children: [
          {
            element: <ProtectedRoute />,
            children: [
              { index: true, element: <ExecutiveDashboardPage /> },
              { path: 'projects', element: <ProjectsListPage /> },
              { path: 'tasks', element: <TasksWorkspacePage /> },
              { path: 'tasks/:id', element: <div>Task Detail View</div> }
            ]
          }
        ]
      }
    ],
    { initialEntries: [initialPath] }
  );

  return render(
    <ThemeProvider>
      <QueryProvider>
        <RouterProvider router={router} />
      </QueryProvider>
    </ThemeProvider>
  );
}

describe('Phase 1.3 Frontend Workspace Tests', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    useAuthStore.getState().clearSession();
  });

  it('renders honest empty state and real aggregates on Executive Dashboard', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/dashboard/overview')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              success: true,
              data: {
                projectSummary: {
                  totalProjects: 0,
                  activeProjects: 0,
                  onHoldProjects: 0,
                  completedProjects: 0,
                  byStatus: { DRAFT: 0, ACTIVE: 0, ON_HOLD: 0, COMPLETED: 0, ARCHIVED: 0 }
                },
                taskSummary: {
                  totalTasks: 0,
                  openTasks: 0,
                  inProgressTasks: 0,
                  blockedTasks: 0,
                  overdueTasks: 0,
                  completedTasks: 0,
                  byStatus: {
                    BACKLOG: 0,
                    TODO: 0,
                    IN_PROGRESS: 0,
                    BLOCKED: 0,
                    IN_REVIEW: 0,
                    DONE: 0,
                    CANCELLED: 0
                  }
                },
                unreadNotificationCount: 0,
                departmentWorkload: [],
                recentProjects: [],
                recentTasks: [],
                recentActivities: []
              },
              meta: { requestId: 'r', timestamp: '' }
            })
          };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({ success: true, data: { unreadCount: 0 }, meta: { requestId: 'r', timestamp: '' } })
        };
      })
    );

    renderWorkspace('/');

    await waitFor(() => {
      expect(
        screen.getByText(/No operational projects or tasks recorded yet/i)
      ).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: /Create First Project/i })).toBeInTheDocument();
  });

  it('renders Tasks list and switches cleanly to Kanban board view', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/tasks?')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              success: true,
              data: [
                {
                  id: '01950000-0000-7000-8000-000000000099',
                  organizationId: OWNER_USER.organizationId,
                  projectId: '01950000-0000-7000-8000-000000000050',
                  projectCode: 'PRJ_ALPHA',
                  projectName: 'Alpha Initiative',
                  departmentId: '01950000-0000-7000-8000-000000000010',
                  departmentCode: 'DEPT-IT',
                  departmentName: 'Software & IT',
                  parentTaskId: null,
                  code: 'PRJ_ALPHA-T1',
                  title: 'Implement Workspace UI',
                  description: null,
                  status: 'TODO',
                  priority: 'HIGH',
                  assigneeUserId: OWNER_USER.id,
                  assigneeName: 'Corporate Owner',
                  assigneeEmail: 'owner@corp.local',
                  createdByUserId: OWNER_USER.id,
                  updatedByUserId: OWNER_USER.id,
                  startDate: null,
                  dueDate: null,
                  completedAt: null,
                  version: 1,
                  createdAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString()
                }
              ],
              meta: {
                requestId: 'r',
                timestamp: '',
                pagination: { page: 1, limit: 15, totalElements: 1, totalPages: 1 }
              }
            })
          };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            data: [],
            meta: {
              requestId: 'r',
              timestamp: '',
              pagination: { page: 1, limit: 100, totalElements: 0, totalPages: 0 }
            }
          })
        };
      })
    );

    renderWorkspace('/tasks');

    await waitFor(() => {
      expect(screen.getByText('Implement Workspace UI')).toBeInTheDocument();
    });

    await userEvent.click(screen.getByRole('button', { name: /Kanban/i }));
    await waitFor(() => {
      expect(screen.getAllByText('IN_PROGRESS').length).toBeGreaterThanOrEqual(2);
    });
  });

  it('opens Notification Bell, displays unread badge, and marks notification as read', async () => {
    let unread = 1;
    let readAt: string | null = null;

    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith('/notifications/unread-count')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({ success: true, data: { unreadCount: unread }, meta: { requestId: 'r', timestamp: '' } })
          };
        }
        if (url.includes('/notifications?')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              success: true,
              data: [
                {
                  id: '01950000-0000-7000-8000-000000000777',
                  organizationId: OWNER_USER.organizationId,
                  recipientUserId: OWNER_USER.id,
                  actorUserId: null,
                  actorName: 'Manager',
                  notificationType: 'TASK_ASSIGNED',
                  title: 'Task assigned: PRJ-T1',
                  description: 'Review operations deliverable',
                  relatedResourceType: 'TASK',
                  relatedResourceId: '01950000-0000-7000-8000-000000000099',
                  readAt,
                  createdAt: new Date().toISOString()
                }
              ],
              meta: {
                requestId: 'r',
                timestamp: '',
                pagination: { page: 1, limit: 15, totalElements: 1, totalPages: 1 }
              }
            })
          };
        }
        if (url.endsWith('/read')) {
          unread = 0;
          readAt = new Date().toISOString();
          return {
            ok: true,
            status: 200,
            json: async () => ({ success: true, data: { readAt }, meta: { requestId: 'r', timestamp: '' } })
          };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({ success: true, data: [], meta: { requestId: 'r', timestamp: '' } })
        };
      })
    );

    renderWorkspace('/projects');

    await waitFor(() => {
      expect(screen.getByTestId('unread-notification-badge')).toHaveTextContent('1');
    });

    await userEvent.click(screen.getByRole('button', { name: /Notifications \(1 unread\)/i }));
    await waitFor(() => {
      expect(screen.getByText('Task assigned: PRJ-T1')).toBeInTheDocument();
    });

    await userEvent.click(screen.getByText('Task assigned: PRJ-T1'));
    await waitFor(() => {
      expect(screen.queryByTestId('unread-notification-badge')).not.toBeInTheDocument();
    });
  });
});
