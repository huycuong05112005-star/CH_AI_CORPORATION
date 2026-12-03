import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppShell } from '../src/app/AppShell.js';
import { QueryProvider } from '../src/app/QueryProvider.js';
import { ThemeProvider } from '../src/app/ThemeProvider.js';
import { SystemStatusPage } from '../src/features/system-status/SystemStatusPage.js';

function renderApp() {
  const router = createMemoryRouter(
    [
      {
        path: '/',
        element: <AppShell />,
        children: [{ index: true, element: <SystemStatusPage /> }]
      }
    ],
    { initialEntries: ['/'] }
  );

  return render(
    <ThemeProvider>
      <QueryProvider>
        <RouterProvider router={router} />
      </QueryProvider>
    </ThemeProvider>
  );
}

describe('AppShell & SystemStatusPage', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('renders real backend health status and toggles theme', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          data: {
            status: 'ok',
            appName: 'CH AI CORPORATION',
            environment: 'development',
            uptimeSeconds: 12,
            timestamp: new Date().toISOString(),
            dependencies: {
              postgres: { status: 'up', latencyMs: 2.1, pgvectorEnabled: true },
              valkey: { status: 'up', latencyMs: 0.8 },
              storage: { status: 'up', driver: 'local', detail: 'Writable' }
            }
          }
        })
      })
    );

    renderApp();

    await waitFor(() => {
      expect(screen.getByText('pgvector: enabled')).toBeInTheDocument();
    });
    expect(screen.getByText('Valkey 9')).toBeInTheDocument();

    const themeButton = screen.getByRole('button', { name: /Switch theme/i });
    await userEvent.click(themeButton);
    expect(themeButton).toHaveAttribute('aria-label', expect.stringContaining('light'));
  });

  it('shows honest error state when backend health endpoint fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new Error('Network offline'))
    );

    renderApp();

    await waitFor(
      () => {
        expect(screen.getByText('Backend Connection Unavailable')).toBeInTheDocument();
      },
      { timeout: 3000 }
    );
  });
});
