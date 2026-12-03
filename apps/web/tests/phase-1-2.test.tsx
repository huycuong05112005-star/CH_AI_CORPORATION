import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppShell } from '../src/app/AppShell.js';
import { QueryProvider } from '../src/app/QueryProvider.js';
import { ThemeProvider } from '../src/app/ThemeProvider.js';
import { ProtectedRoute } from '../src/app/router.js';
import { AuditLogsPage } from '../src/features/audit/AuditLogsPage.js';
import { LoginPage } from '../src/features/auth/LoginPage.js';
import { DepartmentManagementPage } from '../src/features/departments/DepartmentManagementPage.js';
import { UserPreferencesPage } from '../src/features/preferences/UserPreferencesPage.js';
import { WorkforceRegistryPage } from '../src/features/workforce/WorkforceRegistryPage.js';
import { useAuthStore } from '../src/shared/auth-store.js';

function renderWithRoutes(initialPath: string) {
  const router = createMemoryRouter(
    [
      {
        path: '/',
        element: <AppShell />,
        children: [
          { path: 'login', element: <LoginPage /> },
          {
            element: <ProtectedRoute />,
            children: [
              { index: true, element: <div>Protected Home</div> },
              { path: 'departments', element: <DepartmentManagementPage /> },
              { path: 'workforce', element: <WorkforceRegistryPage /> },
              { path: 'preferences', element: <UserPreferencesPage /> },
              { path: 'audit', element: <AuditLogsPage /> }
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
    'organization:update',
    'departments:read',
    'departments:create',
    'departments:update',
    'departments:manage',
    'workforce:read',
    'workforce:create',
    'workforce:update',
    'workforce:activate',
    'workforce:deactivate',
    'audit:read'
  ],
  departmentScopes: [],
  lastLoginAt: null
};

describe('Phase 1.2 Frontend Pages', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    useAuthStore.getState().clearSession();
    document.cookie = 'ch_csrf=; Max-Age=0; path=/';
  });

  it('redirects unauthenticated visitors to /login and authenticates cleanly', async () => {
    useAuthStore.setState({ status: 'unauthenticated', accessToken: null, user: null });

    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith('/auth/login')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              success: true,
              data: {
                accessToken: 'jwt-access-token',
                expiresInSeconds: 900,
                csrfToken: 'csrf-123',
                user: OWNER_USER
              },
              meta: { requestId: 'r1', timestamp: new Date().toISOString() }
            })
          };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            data: {
              userId: OWNER_USER.id,
              organizationId: OWNER_USER.organizationId,
              theme: 'SYSTEM',
              preferredInterface: 'ENTERPRISE_WORKSPACE',
              defaultStartupMode: 'ENTERPRISE_WORKSPACE',
              locale: 'en-US',
              timezone: 'UTC',
              sidebarCollapsed: false,
              updatedAt: new Date().toISOString()
            },
            meta: { requestId: 'r2', timestamp: new Date().toISOString() }
          })
        };
      })
    );

    renderWithRoutes('/');

    await waitFor(() => {
      expect(screen.getByLabelText(/Corporate Email/i)).toBeInTheDocument();
    });

    await userEvent.type(screen.getByLabelText(/Corporate Email/i), 'owner@corp.local');
    await userEvent.type(screen.getByLabelText(/Password/i), 'ValidPassword123!');
    const submitBtn = screen
      .getByLabelText(/Password/i)
      .closest('form')
      ?.querySelector('button[type="submit"]');
    if (!submitBtn) throw new Error('Submit button not found');
    await userEvent.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByText('Protected Home')).toBeInTheDocument();
    });
  });

  it('renders departments and allows creating a department', async () => {
    useAuthStore.setState({
      status: 'authenticated',
      accessToken: 'token',
      user: OWNER_USER
    });

    const deptList = [
      {
        id: '01950000-0000-7000-8000-000000000010',
        organizationId: OWNER_USER.organizationId,
        code: 'SOFTWARE_IT',
        name: 'Software & IT',
        description: 'Engineering systems',
        floorNumber: 6,
        parentDepartmentId: null,
        displayOrder: 6,
        managerUserId: null,
        managerAgentId: null,
        config: {},
        isActive: true,
        agentCount: 2,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      }
    ];

    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes('/departments') && init?.method === 'POST') {
          const created = {
            ...deptList[0],
            id: '01950000-0000-7000-8000-000000000011',
            code: 'LEGAL_OPS',
            name: 'Legal Ops',
            floorNumber: 9
          };
          deptList.push(created);
          return {
            ok: true,
            status: 201,
            json: async () => ({ success: true, data: created, meta: { requestId: 'r', timestamp: '' } })
          };
        }
        if (url.includes('/departments')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({ success: true, data: deptList, meta: { requestId: 'r', timestamp: '' } })
          };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            data: {
              userId: OWNER_USER.id,
              organizationId: OWNER_USER.organizationId,
              theme: 'SYSTEM',
              preferredInterface: 'ENTERPRISE_WORKSPACE',
              defaultStartupMode: 'ENTERPRISE_WORKSPACE',
              locale: 'en-US',
              timezone: 'UTC',
              sidebarCollapsed: false,
              updatedAt: new Date().toISOString()
            },
            meta: { requestId: 'r', timestamp: '' }
          })
        };
      })
    );

    renderWithRoutes('/departments');

    await waitFor(() => {
      expect(screen.getByText('Software & IT')).toBeInTheDocument();
    });

    await userEvent.click(screen.getByRole('button', { name: /New Department/i }));
    await userEvent.type(screen.getByLabelText(/Department Code/i), 'LEGAL_OPS');
    await userEvent.type(screen.getByLabelText(/Department Name/i), 'Legal Ops');
    await userEvent.click(screen.getByRole('button', { name: /^Create Department$/i }));

    await waitFor(() => {
      expect(screen.getByText('Legal Ops')).toBeInTheDocument();
    });
  });

  it('displays honest AI agent configuration states without synthetic runtime indicators', async () => {
    useAuthStore.setState({
      status: 'authenticated',
      accessToken: 'token',
      user: OWNER_USER
    });

    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/agents')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              success: true,
              data: [
                {
                  id: '01950000-0000-7000-8000-000000000020',
                  organizationId: OWNER_USER.organizationId,
                  departmentId: null,
                  departmentCode: null,
                  departmentName: null,
                  code: 'EXEC-CEO',
                  name: 'AI Chief Executive Officer',
                  avatarRef: null,
                  jobTitle: 'Chief Executive Officer',
                  agentTier: 'EXECUTIVE',
                  description: null,
                  responsibilities: [],
                  configStatus: 'CONFIGURED',
                  systemInstructionRef: 'prompts/exec/ceo',
                  modelPolicyRef: {},
                  toolConfigRef: {},
                  knowledgeScopeRef: {},
                  inputSchema: {},
                  outputSchema: {},
                  currentVersion: 1,
                  createdAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString()
                }
              ],
              meta: {
                requestId: 'r',
                timestamp: '',
                pagination: { page: 1, limit: 10, totalElements: 1, totalPages: 1 }
              }
            })
          };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({ success: true, data: [], meta: { requestId: 'r', timestamp: '' } })
        };
      })
    );

    renderWithRoutes('/workforce');

    await waitFor(() => {
      expect(screen.getByText('AI Chief Executive Officer')).toBeInTheDocument();
    });
    expect(screen.queryByText('ONLINE')).not.toBeInTheDocument();
    expect(screen.queryByText('WORKING')).not.toBeInTheDocument();
    expect(screen.queryByText('BUSY')).not.toBeInTheDocument();
  });

  it('shows permission denied banner when /audit-logs returns 403', async () => {
    useAuthStore.setState({
      status: 'authenticated',
      accessToken: 'token',
      user: { ...OWNER_USER, permissions: [] }
    });

    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/audit-logs')) {
          return {
            ok: false,
            status: 403,
            json: async () => ({
              type: 'about:blank',
              title: 'Forbidden',
              status: 403,
              detail: 'You do not have permission to perform this operation.',
              code: 'FORBIDDEN_INSUFFICIENT_PERMISSIONS',
              requestId: 'req-403',
              timestamp: new Date().toISOString()
            })
          };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            data: {
              userId: OWNER_USER.id,
              organizationId: OWNER_USER.organizationId,
              theme: 'SYSTEM',
              preferredInterface: 'ENTERPRISE_WORKSPACE',
              defaultStartupMode: 'ENTERPRISE_WORKSPACE',
              locale: 'en-US',
              timezone: 'UTC',
              sidebarCollapsed: false,
              updatedAt: new Date().toISOString()
            },
            meta: { requestId: 'r', timestamp: '' }
          })
        };
      })
    );

    renderWithRoutes('/audit');

    await waitFor(() => {
      expect(screen.getByText(/Insufficient Permissions \(403\)/i)).toBeInTheDocument();
    });
  });
});
