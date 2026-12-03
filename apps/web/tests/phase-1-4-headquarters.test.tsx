import type { HeadquartersDepartmentInspectorDto, HeadquartersOverviewDto } from '@ch/contracts';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppShell } from '../src/app/AppShell.js';
import { QueryProvider } from '../src/app/QueryProvider.js';
import { ThemeProvider } from '../src/app/ThemeProvider.js';
import { ProtectedRoute } from '../src/app/router.js';
import { HeadquartersPage } from '../src/features/virtual-headquarters/components/HeadquartersPage.js';
import { useHeadquartersStore } from '../src/features/virtual-headquarters/state/headquarters.store.js';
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
    'tasks:read',
    'workforce:read',
    'activity:read'
  ],
  departmentScopes: [],
  lastLoginAt: null
};

const MKT_DEPT_ID = '01950000-0000-7000-8000-000000000077';
const IT_DEPT_ID = '01950000-0000-7000-8000-000000000088';

function createOverviewPayload(): HeadquartersOverviewDto {
  return {
    organization: {
      id: OWNER_USER.organizationId,
      code: 'CH-CORP',
      name: 'CH AI Corporation',
      timezone: 'Asia/Ho_Chi_Minh',
      locale: 'en-US'
    },
    lastUpdatedAt: '2026-12-03T10:15:00.000Z',
    totals: {
      departmentCount: 8,
      projectCount: 3,
      openTasks: 7,
      overdueTasks: 1,
      configuredAgentsCount: 12
    },
    executiveZone: {
      floorNumber: 10,
      title: 'Executive Zone',
      description: 'Corporate governance and static Executive AI blueprints.',
      humanExecutives: [
        {
          userId: OWNER_USER.id,
          fullName: 'Corporate Owner',
          roleCodes: ['COMPANY_OWNER']
        }
      ],
      executiveAgents: [
        {
          id: '01950000-0000-7000-8000-0000000000aa',
          code: 'EXEC-CEO',
          name: 'AI CEO',
          jobTitle: 'Executive Coordinator',
          agentTier: 'EXECUTIVE',
          configStatus: 'CONFIGURED',
          departmentId: null,
          departmentName: null
        }
      ],
      supervisorAgentsCount: 1
    },
    infrastructure: {
      authorized: true,
      floorNumber: 0,
      floorLabel: 'B1',
      title: 'Infrastructure Basement',
      apiStatus: 'up',
      uptimeSeconds: 1280,
      postgres: { status: 'up', latencyMs: 3, pgvectorEnabled: true },
      valkey: { status: 'up', latencyMs: 1 },
      storage: { status: 'up' },
      futurePhasesNote:
        'Temporal workflows, live AI runtime agents, and streaming telemetry are deferred to later phases.'
    },
    floors: [
      {
        floorNumber: 10,
        floorLabel: 'F10',
        kind: 'EXECUTIVE',
        title: 'Executive Zone',
        subtitle: 'Corporate command floor',
        departments: []
      },
      {
        floorNumber: 9,
        floorLabel: 'F9',
        kind: 'RESERVED',
        title: 'Reserved Future Floor',
        subtitle: 'Reserved architectural expansion',
        departments: []
      },
      {
        floorNumber: 7,
        floorLabel: 'F7',
        kind: 'DEPARTMENT',
        title: 'Marketing & Brand',
        subtitle: 'Growth and campaign operations',
        departments: [
          {
            departmentId: MKT_DEPT_ID,
            departmentCode: 'MKT',
            departmentName: 'Marketing & Brand',
            description: 'Growth, brand, and campaign execution.',
            floorNumber: 7,
            displayOrder: 7,
            isActive: true,
            managerUserId: OWNER_USER.id,
            managerName: 'Corporate Owner',
            projectCount: 2,
            activeProjectCount: 1,
            totalTasks: 5,
            openTasks: 4,
            backlogTasks: 0,
            todoTasks: 1,
            inProgressTasks: 2,
            inReviewTasks: 1,
            blockedTasks: 0,
            overdueTasks: 1,
            completedTasks: 1,
            humanMemberCount: 2,
            totalWorkforceCount: 3,
            configuredWorkforceCount: 2,
            draftWorkforceCount: 1,
            disabledWorkforceCount: 0,
            operationalStatus: 'ATTENTION_REQUIRED'
          }
        ]
      },
      {
        floorNumber: 6,
        floorLabel: 'F6',
        kind: 'DEPARTMENT',
        title: 'Software & IT',
        subtitle: 'Engineering platform delivery',
        departments: [
          {
            departmentId: IT_DEPT_ID,
            departmentCode: 'IT',
            departmentName: 'Software & IT',
            description: 'Platform engineering and reliability.',
            floorNumber: 6,
            displayOrder: 6,
            isActive: true,
            managerUserId: null,
            managerName: null,
            projectCount: 1,
            activeProjectCount: 1,
            totalTasks: 3,
            openTasks: 3,
            backlogTasks: 0,
            todoTasks: 2,
            inProgressTasks: 1,
            inReviewTasks: 0,
            blockedTasks: 0,
            overdueTasks: 0,
            completedTasks: 0,
            humanMemberCount: 3,
            totalWorkforceCount: 3,
            configuredWorkforceCount: 3,
            draftWorkforceCount: 0,
            disabledWorkforceCount: 0,
            operationalStatus: 'ACTIVE_WORK'
          }
        ]
      },
      {
        floorNumber: 0,
        floorLabel: 'B1',
        kind: 'INFRASTRUCTURE',
        title: 'Infrastructure Basement',
        subtitle: 'PostgreSQL 18, Valkey 9 & Local Storage',
        departments: []
      }
    ]
  };
}

function createDepartmentInspectorPayload(
  departmentId: string
): HeadquartersDepartmentInspectorDto {
  const overview = createOverviewPayload();
  const summary =
    overview.floors.flatMap((f) => f.departments).find((d) => d.departmentId === departmentId) ??
    overview.floors[2]!.departments[0]!;

  return {
    summary,
    humanMembers: [
      {
        id: '01950000-0000-7000-8000-000000000401',
        userId: OWNER_USER.id,
        fullName: 'Corporate Owner',
        email: 'owner@corp.local',
        memberRole: 'LEAD'
      }
    ],
    workforceAgents: [
      {
        id: '01950000-0000-7000-8000-000000000301',
        organizationId: OWNER_USER.organizationId,
        departmentId,
        departmentCode: summary.departmentCode,
        departmentName: summary.departmentName,
        code: 'MKT-LEAD',
        name: 'Marketing Blueprint Lead',
        jobTitle: 'Brand Strategist',
        agentTier: 'MANAGER',
        configStatus: 'CONFIGURED',
        systemPromptTemplate: 'You coordinate brand campaigns.',
        capabilitiesSummary: 'Campaign planning blueprint.',
        modelProfileJson: {},
        toolPolicyJson: {},
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z'
      }
    ],
    recentActivities: [
      {
        id: '01950000-0000-7000-8000-000000000501',
        organizationId: OWNER_USER.organizationId,
        actorUserId: OWNER_USER.id,
        actorUserName: 'Corporate Owner',
        departmentId,
        departmentName: summary.departmentName,
        projectId: '01950000-0000-7000-8000-000000000101',
        taskId: '01950000-0000-7000-8000-000000000201',
        eventType: 'TASK_UPDATED',
        summary: 'Updated campaign press kit deadline',
        payloadJson: {},
        createdAt: '2026-12-03T09:50:00.000Z'
      }
    ],
    lastUpdatedAt: '2026-12-03T10:15:00.000Z'
  };
}

function renderWithAppRouter(initialPath: string) {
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
              { index: true, element: <div data-testid="workspace-home">Workspace Dashboard</div> },
              {
                path: 'departments/:id',
                element: <div data-testid="dept-workspace">Department Workspace Detail</div>
              },
              { path: 'hq', element: <HeadquartersPage /> }
            ]
          }
        ]
      }
    ],
    { initialEntries: [initialPath] }
  );

  return {
    router,
    ...render(
      <ThemeProvider>
        <QueryProvider>
          <RouterProvider router={router} />
        </QueryProvider>
      </ThemeProvider>
    )
  };
}

function createJsonResponse(data: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => ({ success: status < 400, data })
  };
}

describe('Phase 1.4 Virtual Headquarters Frontend', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    useAuthStore.getState().clearSession();
    useHeadquartersStore.setState({
      selectedFloorNumber: null,
      selectedDepartmentId: null,
      selectedProjectId: null,
      selectedTaskId: null,
      selectedAgentId: null,
      lastWorkspacePath: '/',
      cameraMode: 'BUILDING_OVERVIEW',
      cutawayMode: 'COMPLETE',
      zoomStep: 0,
      resetCounter: 0,
      renderPreference: 'AUTO',
      renderFailureReason: null,
      sceneMetrics: null
    });
  });

  it('shows loading state and honest error banner when HQ overview API fails', async () => {
    let rejectOverview: (err: unknown) => void;
    const overviewPromise = new Promise((_, reject) => {
      rejectOverview = reject;
    });

    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/headquarters/overview')) {
          return overviewPromise;
        }
        if (url.includes('/users/me/preferences')) {
          return createJsonResponse({
            theme: 'LIGHT',
            sidebarCollapsed: false,
            defaultStartupMode: 'ENTERPRISE_WORKSPACE',
            preferredInterface: 'ENTERPRISE_WORKSPACE'
          });
        }
        return createJsonResponse({ items: [], totalUnread: 0 });
      })
    );

    renderWithAppRouter('/hq');

    expect(
      screen.getByText(/Loading Virtual Headquarters live operational state/i)
    ).toBeInTheDocument();

    rejectOverview!(new Error('Database unavailable'));

    await waitFor(
      () => {
        expect(screen.getByText('Unable to Load Virtual Headquarters')).toBeInTheDocument();
      },
      { timeout: 3500 }
    );
  });

  it('renders 2D Fallback automatically when WebGL 2 is unsupported, supports keyboard floor nav, inspector & Escape', async () => {
    const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/headquarters/overview')) {
        return createJsonResponse(createOverviewPayload());
      }
      if (url.includes(`/headquarters/departments/${MKT_DEPT_ID}/summary`)) {
        return createJsonResponse(createDepartmentInspectorPayload(MKT_DEPT_ID));
      }
      if (url.includes('/users/me/preferences')) {
        return createJsonResponse({
          theme: 'LIGHT',
          sidebarCollapsed: false,
          defaultStartupMode: 'ENTERPRISE_WORKSPACE',
          preferredInterface: 'VIRTUAL_HQ'
        });
      }
      return createJsonResponse({ items: [], totalUnread: 0 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const user = userEvent.setup();
    const { router } = renderWithAppRouter('/hq');

    await waitFor(() => {
      expect(screen.getByTestId('hq-2d-fallback')).toBeInTheDocument();
    });
    expect(screen.getByText('CH AI Corporation — Virtual Headquarters')).toBeInTheDocument();
    expect(screen.getByText('2D Interactive Fallback')).toBeInTheDocument();
    expect(screen.getByText('1 Overdue')).toBeInTheDocument();

    // Keyboard navigation on FloorNavigation
    const floorNav = screen.getByRole('navigation', { name: 'Headquarters Floors Navigation' });
    const navF10 = within(floorNav).getByRole('button', { name: /F10.*Executive Zone/i });
    navF10.focus();
    fireEvent.keyDown(navF10, { key: 'ArrowDown' });
    const navF9 = within(floorNav).getByRole('button', { name: /F9.*Reserved Future Floor/i });
    expect(document.activeElement).toBe(navF9);

    // Select Marketing floor via FloorNavigation -> opens Department Inspector with real counts
    const navMkt = within(floorNav).getByRole('button', { name: /F7.*Marketing & Brand/i });
    await user.click(navMkt);

    await waitFor(() => {
      expect(screen.getByRole('region', { name: 'Department Inspector' })).toBeInTheDocument();
      expect(screen.getByText('Marketing Blueprint Lead')).toBeInTheDocument();
      expect(screen.getByText(/Updated campaign press kit deadline/i)).toBeInTheDocument();
    });

    // Escape key closes inspector
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('region', { name: 'Department Inspector' })).not.toBeInTheDocument();
    });

    // Re-open Marketing and click Open Department Workspace CTA
    await user.click(navMkt);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Open Department Workspace/i })).toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: /Open Department Workspace/i }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe(`/departments/${MKT_DEPT_ID}`);
      expect(screen.getByTestId('dept-workspace')).toBeInTheDocument();
    });
  });

  it('preserves department context across ModeSwitcher and respects defaultStartupMode=VIRTUAL_HQ', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/headquarters/overview')) {
          return createJsonResponse(createOverviewPayload());
        }
        if (url.includes(`/headquarters/departments/${MKT_DEPT_ID}/summary`)) {
          return createJsonResponse(createDepartmentInspectorPayload(MKT_DEPT_ID));
        }
        if (url.includes('/users/me/preferences')) {
          return createJsonResponse({
            theme: 'LIGHT',
            sidebarCollapsed: false,
            defaultStartupMode: 'VIRTUAL_HQ',
            preferredInterface: 'VIRTUAL_HQ'
          });
        }
        return createJsonResponse({ items: [], totalUnread: 0 });
      })
    );

    const user = userEvent.setup();
    const { router } = renderWithAppRouter('/');

    // Startup mode = VIRTUAL_HQ redirects initial `/` load cleanly to `/hq`
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/hq');
    });

    // Select Marketing -> navigate to Department Workspace -> ModeSwitcher back to Virtual HQ preserves Marketing
    await waitFor(() => {
      const floorNav = screen.getByRole('navigation', { name: 'Headquarters Floors Navigation' });
      expect(within(floorNav).getByRole('button', { name: /F7.*Marketing & Brand/i })).toBeInTheDocument();
    });
    const floorNav = screen.getByRole('navigation', { name: 'Headquarters Floors Navigation' });
    await user.click(within(floorNav).getByRole('button', { name: /F7.*Marketing & Brand/i }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Open Department Workspace/i })).toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: /Open Department Workspace/i }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe(`/departments/${MKT_DEPT_ID}`);
    });

    // Switch back to Virtual HQ via ModeSwitcher
    await user.click(screen.getByRole('button', { name: 'Virtual HQ mode' }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/hq');
      expect(router.state.location.search).toContain(`departmentId=${MKT_DEPT_ID}`);
    });

    // Switch back to Enterprise Workspace via ModeSwitcher -> returns to preserved department workspace
    await user.click(screen.getByRole('button', { name: 'Workspace mode' }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(`/departments/${MKT_DEPT_ID}`);
    });
  });

  it('activates 2D fallback on runtime render failure and refetches live state on Refresh click', async () => {
    let fetchCount = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/headquarters/overview')) {
          fetchCount += 1;
          return createJsonResponse(createOverviewPayload());
        }
        if (url.includes('/users/me/preferences')) {
          return createJsonResponse({
            theme: 'LIGHT',
            sidebarCollapsed: false,
            defaultStartupMode: 'ENTERPRISE_WORKSPACE',
            preferredInterface: 'ENTERPRISE_WORKSPACE'
          });
        }
        return createJsonResponse({ items: [], totalUnread: 0 });
      })
    );

    const user = userEvent.setup();
    renderWithAppRouter('/hq');

    await waitFor(() => {
      expect(screen.getByTestId('hq-2d-fallback')).toBeInTheDocument();
    });
    expect(fetchCount).toBe(1);

    useHeadquartersStore.getState().reportRenderFailure('Simulated WebGL Context Lost');
    await waitFor(() => {
      expect(screen.getByText('Simulated WebGL Context Lost')).toBeInTheDocument();
    });

    const refreshBtn = screen.getByRole('button', { name: /^Refresh$/i });
    await user.click(refreshBtn);

    await waitFor(() => {
      expect(fetchCount).toBeGreaterThanOrEqual(2);
    });
  });
});
