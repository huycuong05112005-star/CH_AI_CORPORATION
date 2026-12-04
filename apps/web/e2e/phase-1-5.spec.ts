import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const OWNER_EMAIL = process.env.E2E_OWNER_EMAIL ?? 'e2e.owner@corp.local';
const OWNER_PASSWORD = process.env.E2E_OWNER_PASSWORD ?? 'E2EOwnerPassword!2026';
const EMP_EMAIL = process.env.E2E_EMP_EMAIL ?? 'e2e.employee@corp.local';
const EMP_PASSWORD = process.env.E2E_EMP_PASSWORD ?? 'E2EEmployeePass!2026';

async function signIn(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('Corporate Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.locator('form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/($|hq)/);
}

test('Phase 1.5 Dual-Mode Live Synchronization, Catch-Up Recovery, Notifications, Fallback & A11y', async ({
  browser
}) => {
  test.setTimeout(150_000);

  const hqContext = await browser.newContext();
  const wsContext = await browser.newContext();
  const empContext = await browser.newContext();

  const pageHQ = await hqContext.newPage();
  const pageWS = await wsContext.newPage();
  const pageEmp = await empContext.newPage();

  const hqErrors: string[] = [];
  pageHQ.on('pageerror', (err) => hqErrors.push(err.message));

  try {
    // 1. Sign in Owner on Virtual HQ & select Marketing (F7) with Inspector open
    await signIn(pageHQ, OWNER_EMAIL, OWNER_PASSWORD);
    await expect(pageHQ.getByTestId('realtime-connection-indicator')).toHaveText('Live', {
      timeout: 15_000
    });
    await pageHQ.getByRole('button', { name: 'Virtual HQ mode' }).click();
    await expect(pageHQ).toHaveURL(/\/hq$/);

    const floorNav = pageHQ.getByRole('navigation', { name: 'Headquarters Floors Navigation' });
    await floorNav.getByRole('button', { name: /F7.*Marketing/i }).click();
    const inspector = pageHQ.getByRole('region', { name: 'Department Inspector' });
    await expect(inspector).toBeVisible();
    await expect(inspector.getByText(/F7 · DEPT-MARKETING/)).toBeVisible();
    await expect(inspector.getByText('Attention')).not.toBeVisible();

    // 2. Sign in Employee in separate browser context -> verify Live SSE connection
    await signIn(pageEmp, EMP_EMAIL, EMP_PASSWORD);
    await expect(pageEmp.getByTestId('realtime-connection-indicator')).toHaveText('Live', {
      timeout: 15_000
    });
    const bellBtn = pageEmp.getByRole('button', { name: /Notifications/i });
    const initialBellLabel = (await bellBtn.getAttribute('aria-label')) ?? '';
    const initialUnreadMatch = initialBellLabel.match(/(\d+)\s+unread/i);
    const initialUnread = initialUnreadMatch ? Number(initialUnreadMatch[1]) : 0;

    // 3. Sign in Owner in Workspace Context (pageWS) & mutate Project + Overdue Task
    await signIn(pageWS, OWNER_EMAIL, OWNER_PASSWORD);
    const wsNav = pageWS.getByRole('navigation', { name: 'Primary Navigation' });
    await wsNav.getByRole('link', { name: 'Projects', exact: true }).click();
    await pageWS.getByRole('button', { name: /New Project/i }).click();
    await pageWS.getByLabel('Project Code').fill('PRJ_P15_SYNC');
    await pageWS.getByLabel('Department').selectOption({ label: 'Floor 7 — Marketing' });
    await pageWS.getByLabel('Project Name').fill('Phase 1.5 Live Sync Project');
    await pageWS.getByRole('button', { name: /Create Project/i }).click();
    await expect(pageWS).toHaveURL(/\/projects\/.+/);

    // Add Employee to project & create overdue task assigned to Employee
    await pageWS.getByRole('tab', { name: 'members' }).click();
    await pageWS
      .getByLabel('Select human user to add')
      .selectOption({ label: `E2E Employee (${EMP_EMAIL})` });
    await pageWS.getByRole('button', { name: /Add Member/i }).click();
    await expect(pageWS.getByText(EMP_EMAIL, { exact: true })).toBeVisible();

    // Prompt notification delivery on Employee context (< 10s, without 30s polling!)
    await expect
      .poll(
        async () => {
          const lbl = (await bellBtn.getAttribute('aria-label')) ?? '';
          const m = lbl.match(/(\d+)\s+unread/i);
          return m ? Number(m[1]) : 0;
        },
        { timeout: 10_000 }
      )
      .toBeGreaterThan(initialUnread);

    await pageWS.getByRole('tab', { name: 'tasks' }).click();
    await pageWS.getByRole('button', { name: /Add Task/i }).click();
    await pageWS.getByLabel('Task Title').fill('Realtime Overdue Sync Task');
    await pageWS
      .getByLabel('Human Assignee')
      .selectOption({ label: `E2E Employee (${EMP_EMAIL})` });
    await pageWS.getByRole('dialog').getByRole('button', { name: /^Create Task$/i }).click();
    await pageWS.getByRole('link', { name: 'Realtime Overdue Sync Task' }).click();
    await expect(pageWS).toHaveURL(/\/tasks\/.+/);

    await pageWS.locator('#task-due-input').fill('2025-01-15');
    await pageWS.getByRole('button', { name: /Save Task/i }).click();
    await expect(pageWS.getByText('Task saved.')).toBeVisible();
    await pageWS.getByRole('button', { name: 'Move to TODO' }).click();
    await expect(pageWS.getByRole('button', { name: 'Move to IN_PROGRESS' })).toBeVisible();
    await pageWS.getByRole('button', { name: 'Move to IN_PROGRESS' }).click();
    await expect(pageWS.getByRole('button', { name: 'Move to DONE' })).toBeVisible();

    // Scenario A & B: Verify pageHQ updates AUTOMATICALLY (inspector stayed open on F7 Marketing!)
    await expect(inspector).toBeVisible();
    await expect(inspector.getByText('Attention')).toBeVisible({ timeout: 10_000 });

    // Complete task in Workspace -> pageHQ automatically clears Attention badge
    await pageWS.getByRole('button', { name: 'Move to DONE' }).click();
    await expect(pageWS.getByText('DONE', { exact: true }).first()).toBeVisible();
    await expect(inspector.getByText('Attention')).not.toBeVisible({ timeout: 10_000 });

    // Scenario D: Update Department configuration in Workspace -> Inspector reflects update live
    await wsNav.getByRole('link', { name: 'Departments', exact: true }).click();
    const marketingCard = pageWS
      .locator('.grid > div')
      .filter({ has: pageWS.getByText('DEPT-MARKETING', { exact: true }) })
      .first();
    await marketingCard.getByRole('button', { name: /^Edit$/i }).click();
    await pageWS
      .locator('#edit-dept-desc')
      .fill('Realtime Verified Marketing Operations & Live Brand Campaigns');
    await pageWS.getByRole('button', { name: /Save Changes/i }).click();
    await expect(
      inspector.getByText('Realtime Verified Marketing Operations & Live Brand Campaigns')
    ).toBeVisible({ timeout: 10_000 });

    // Scenario E: Offline interruption on pageHQ -> make task change in pageWS -> reconnect & catch up
    await hqContext.setOffline(true);
    await expect(pageHQ.getByTestId('realtime-connection-indicator')).toHaveText(
      /Offline|Reconnecting/,
      { timeout: 10_000 }
    );

    await wsNav.getByRole('link', { name: 'Projects', exact: true }).click();
    await pageWS.getByRole('link', { name: 'Phase 1.5 Live Sync Project' }).click();
    await pageWS.getByRole('tab', { name: 'tasks' }).click();
    await pageWS.getByRole('button', { name: /Add Task/i }).click();
    await pageWS.getByLabel('Task Title').fill('Catchup Verification Task');
    await pageWS.getByRole('dialog').getByRole('button', { name: /^Create Task$/i }).click();
    await pageWS.getByRole('link', { name: 'Catchup Verification Task' }).click();
    await pageWS.locator('#task-due-input').fill('2025-01-15');
    await pageWS.getByRole('button', { name: /Save Task/i }).click();
    await expect(pageWS.getByText('Task saved.')).toBeVisible();

    // Reconnect pageHQ -> auto catch-up recovers missed overdue event cleanly without page reload!
    await hqContext.setOffline(false);
    await expect(pageHQ.getByTestId('realtime-connection-indicator')).toHaveText('Live', {
      timeout: 15_000
    });
    await expect(inspector.getByText('Attention')).toBeVisible({ timeout: 10_000 });

    // Accessibility audit on live Workspace/HQ bar including ConnectionStatusIndicator
    await pageHQ.evaluate(() => document.documentElement.classList.remove('dark'));
    await pageHQ.waitForTimeout(250);
    const axeRes = await new AxeBuilder({ page: pageHQ })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    const blocking = axeRes.violations.filter(
      (v) => v.impact === 'critical' || v.impact === 'serious'
    );
    await expect(blocking).toEqual([]);
    expect(hqErrors).toEqual([]);

    // Scenario H (Frontend degraded resilience): simulate SSE endpoint unavailable -> app stays usable
    await pageHQ.route('**/api/v1/events/stream*', (route) => route.abort('failed'));
    await pageHQ.reload();
    await expect(pageHQ.getByRole('heading', { name: /Virtual Headquarters/i })).toBeVisible();
    await expect(pageHQ.getByTestId('realtime-connection-indicator')).toHaveText(
      /Reconnecting|Offline/,
      { timeout: 10_000 }
    );
    expect(hqErrors).toEqual([]);
  } finally {
    await hqContext.close();
    await wsContext.close();
    await empContext.close();
  }
});
