import { createBrowserRouter } from 'react-router';
import { AppShell } from './AppShell.js';
import { SystemStatusPage } from '../features/system-status/SystemStatusPage.js';

export const appRouter = createBrowserRouter([
  {
    path: '/',
    element: <AppShell />,
    children: [
      {
        index: true,
        element: <SystemStatusPage />
      }
    ]
  }
]);
