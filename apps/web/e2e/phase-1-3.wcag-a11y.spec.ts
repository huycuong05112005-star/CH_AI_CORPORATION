import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const OWNER_EMAIL = process.env.E2E_OWNER_EMAIL ?? 'e2e.owner@corp.local';
const OWNER_PASSWORD = process.env.E2E_OWNER_PASSWORD ?? 'E2EOwnerPassword!2026';

interface AxeFindingSummary {
  screen: string;
  id: string;
  impact: string | null | undefined;
  help: string;
  nodesCount: number;
  sampleTargets: string[];
}

async function scanScreen(
  page: Page,
  screen: string,
  findings: AxeFindingSummary[]
) {
  await page.waitForTimeout(400);
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();

  for (const v of results.violations) {
    findings.push({
      screen,
      id: v.id,
      impact: v.impact,
      help: v.help,
      nodesCount: v.nodes.length,
      sampleTargets: v.nodes.slice(0, 3).map((n) => n.target.join(' '))
    });
  }
  return results;
}

test('Phase 1.3 Accessibility Audit across all Enterprise Workspace screens (WCAG 2.2 AA)', async ({
  page
}) => {
  test.setTimeout(90_000);
  const findings: AxeFindingSummary[] = [];

  // 1. Login + form validation error state
  await page.goto('/login');
  await page.locator('form button[type="submit"]').click();
  await expect(page.getByText(/invalid|expected|email/i).first()).toBeVisible();
  await scanScreen(page, 'Login (validation error)', findings);

  // Sign in cleanly
  await page.getByLabel('Corporate Email').fill(OWNER_EMAIL);
  await page.getByLabel('Password').fill(OWNER_PASSWORD);
  await page.locator('form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/$/);

  // Force Light mode explicitly via UI theme button & wait for CSS transitions to settle
  const themeBtn = page.getByRole('button', { name: /^Switch theme:/i });
  while (await page.evaluate(() => document.documentElement.classList.contains('dark'))) {
    await themeBtn.click();
    await page.waitForTimeout(250);
  }

  // 2. Executive Dashboard (Light Mode)
  await expect(page.getByRole('heading', { name: 'Executive Dashboard' })).toBeVisible();
  await scanScreen(page, 'Executive Dashboard (Light Mode)', findings);

  // 3. Projects List + Create Project
  const nav = page.getByRole('navigation', { name: 'Primary Navigation' });
  await nav.getByRole('link', { name: 'Projects', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Projects' })).toBeVisible();
  await scanScreen(page, 'Projects List', findings);

  await page.getByRole('button', { name: /New Project/i }).click();
  await expect(page.getByRole('heading', { name: 'Create Project' })).toBeVisible();
  await scanScreen(page, 'Create Project', findings);

  // Create self-contained project + task + file for detail screen verification
  await page.getByLabel('Project Code').fill('PRJ_A11Y_01');
  await page.getByLabel('Department').selectOption({ label: 'Floor 8 — Creative & Media' });
  await page.getByLabel('Project Name').fill('Accessibility Verification Initiative');
  await page.getByRole('button', { name: /Create Project/i }).click();
  await expect(page).toHaveURL(/\/projects\/.+/);
  await expect(page.getByRole('heading', { name: 'Accessibility Verification Initiative' })).toBeVisible();

  // 4. Project Details tabs + Edit Modal
  await scanScreen(page, 'Project Detail (Overview)', findings);

  await page.getByRole('button', { name: /Edit Project/i }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await scanScreen(page, 'Project Detail (Edit Dialog)', findings);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();

  await page.getByRole('tab', { name: 'tasks' }).click();
  await page.getByRole('button', { name: /Add Task/i }).click();
  await page.getByLabel('Task Title').fill('Verify WCAG Contrast and Landmarks');
  await page.getByRole('dialog').getByRole('button', { name: /^Create Task$/i }).click();
  await expect(page.getByRole('link', { name: 'Verify WCAG Contrast and Landmarks' })).toBeVisible();
  await scanScreen(page, 'Project Detail (Tasks Tab)', findings);

  await page.getByRole('tab', { name: 'members' }).click();
  await scanScreen(page, 'Project Detail (Members Tab)', findings);

  await page.getByRole('tab', { name: 'files' }).click();
  await scanScreen(page, 'Project Detail (Files Tab)', findings);

  await page.getByRole('tab', { name: 'activity' }).click();
  await scanScreen(page, 'Project Detail (Activity Tab)', findings);

  // 5. Task Details + File Attachments
  await page.getByRole('tab', { name: 'tasks' }).click();
  await page.getByRole('link', { name: 'Verify WCAG Contrast and Landmarks' }).click();
  await expect(page).toHaveURL(/\/tasks\/.+/);
  await page.getByLabel('Upload deliverable file').setInputFiles({
    name: 'a11y-checklist.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('WCAG 2.2 AA verification checklist\n')
  });
  await expect(page.getByText('a11y-checklist.txt', { exact: true })).toBeVisible();
  await scanScreen(page, 'Task Detail + File Attachments', findings);

  // 6. Tasks Workspace (List + Kanban + Create Dialog)
  await nav.getByRole('link', { name: 'Tasks', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Business Tasks' })).toBeVisible();
  await scanScreen(page, 'Tasks Workspace (List)', findings);
  await page.getByRole('button', { name: /Kanban/i }).click();
  await scanScreen(page, 'Tasks Workspace (Kanban)', findings);

  // 7. Department Workspace (Keyboard Tab Navigation + Tabs)
  await nav.getByRole('link', { name: 'Departments', exact: true }).click();
  await page.getByRole('link', { name: 'Creative & Media' }).click();
  await expect(page.getByRole('heading', { name: 'Creative & Media' })).toBeVisible();
  await scanScreen(page, 'Department Workspace (Overview)', findings);

  const overviewTab = page.getByRole('tab', { name: 'Overview' });
  await overviewTab.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Projects' })).toHaveAttribute('aria-selected', 'true');

  await page.getByRole('tab', { name: 'AI Workforce' }).click();
  await scanScreen(page, 'Department Workspace (AI Workforce)', findings);

  // 8. Activity Feed
  await nav.getByRole('link', { name: 'Activity', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Activity Timeline' })).toBeVisible();
  await scanScreen(page, 'Activity Feed', findings);

  // 9. Notification Center open
  await page.getByRole('button', { name: /Notifications/i }).click();
  await expect(page.getByRole('region', { name: 'Notification Center' })).toBeVisible();
  await scanScreen(page, 'Notification Center (Open)', findings);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('region', { name: 'Notification Center' })).toBeHidden();

  // 10. Dark mode contrast verification on Executive Dashboard
  await nav.getByRole('link', { name: 'Executive Dashboard', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Executive Dashboard' })).toBeVisible();
  await page.evaluate(() => document.documentElement.classList.add('dark'));
  await page.waitForTimeout(250);
  await scanScreen(page, 'Executive Dashboard (Dark Mode)', findings);
  await page.evaluate(() => document.documentElement.classList.remove('dark'));
  await page.waitForTimeout(250);

  // 11. Responsive Mobile Navigation + Drawer open
  await page.setViewportSize({ width: 390, height: 844 });
  await nav.waitFor({ state: 'hidden' }).catch(() => undefined);
  await page.getByRole('button', { name: 'Open navigation menu' }).click();
  await expect(page.getByRole('dialog', { name: 'Mobile Navigation' })).toBeVisible();
  await scanScreen(page, 'Mobile Responsive Navigation Drawer', findings);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Mobile Navigation' })).toBeHidden();

  console.log('AXE_FINDINGS_JSON=' + JSON.stringify(findings));

  const blocking = findings.filter(
    (f) => f.impact === 'critical' || f.impact === 'serious'
  );
  expect(
    blocking,
    `Found critical/serious WCAG violations: ${JSON.stringify(blocking)}`
  ).toEqual([]);
});
