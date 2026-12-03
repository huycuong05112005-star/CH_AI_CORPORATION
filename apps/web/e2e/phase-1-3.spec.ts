import { expect, test } from '@playwright/test';

const OWNER_EMAIL = process.env.E2E_OWNER_EMAIL ?? 'e2e.owner@corp.local';
const OWNER_PASSWORD = process.env.E2E_OWNER_PASSWORD ?? 'E2EOwnerPassword!2026';
const EMP_EMAIL = process.env.E2E_EMP_EMAIL ?? 'e2e.employee@corp.local';
const EMP_PASSWORD = process.env.E2E_EMP_PASSWORD ?? 'E2EEmployeePass!2026';

test('Phase 1.3 Scenarios A-F: Projects, Tasks, Dept Workspace, Dashboard, Notifications & Files', async ({
  page
}) => {
  const nav = page.getByRole('navigation', { name: 'Primary Navigation' });

  // Scenario A: Owner logs in and creates + updates a project
  await page.goto('/login');
  await page.getByLabel('Corporate Email').fill(OWNER_EMAIL);
  await page.getByLabel('Password').fill(OWNER_PASSWORD);
  await page.locator('form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/$/);

  await nav.getByRole('link', { name: 'Projects', exact: true }).click();
  await expect(page).toHaveURL(/\/projects$/);
  await page.getByRole('button', { name: /New Project/i }).click();
  await expect(page).toHaveURL(/\/projects\/new$/);

  await page.getByLabel('Project Code').fill('PRJ_E2E_01');
  await page.getByLabel('Department').selectOption({ label: 'Floor 8 — Creative & Media' });
  await page.getByLabel('Project Name').fill('Phase 1.3 E2E Operations Rollout');
  await page.getByLabel('Executive Summary').fill('End-to-end verified business project');
  await page.getByRole('button', { name: /Create Project/i }).click();

  await expect(page).toHaveURL(/\/projects\/.+/);
  await expect(page.getByText('Phase 1.3 E2E Operations Rollout')).toBeVisible();

  // Update project & verify reload persistence
  await page.getByRole('button', { name: /Edit Project/i }).click();
  await page.getByRole('dialog').getByLabel('Name').fill('Phase 1.3 E2E Operations Updated');
  await page.getByRole('dialog').getByRole('button', { name: /Save Changes/i }).click();
  await expect(page.getByText('Phase 1.3 E2E Operations Updated')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Phase 1.3 E2E Operations Updated')).toBeVisible();

  // Add second human user to project members so assignment & notification scenario works
  await page.getByRole('tab', { name: 'members' }).click();
  await page.getByLabel('Select human user to add').selectOption({ label: `E2E Employee (${EMP_EMAIL})` });
  await page.getByRole('button', { name: /Add Member/i }).click();
  await expect(page.getByText(EMP_EMAIL, { exact: true })).toBeVisible();

  // Scenario B: Create task inside project, assign to human employee, add subtask, change status, comment, reload
  await page.getByRole('tab', { name: 'tasks' }).click();
  await page.getByRole('button', { name: /Add Task/i }).click();
  await page.getByLabel('Task Title').fill('Verify Business Operations SOP');
  await page.getByLabel('Human Assignee').selectOption({ label: `E2E Employee (${EMP_EMAIL})` });
  await page.getByRole('dialog').getByRole('button', { name: /^Create Task$/i }).click();

  await expect(page.getByText('Verify Business Operations SOP')).toBeVisible();
  await page.getByRole('link', { name: 'Verify Business Operations SOP' }).click();
  await expect(page).toHaveURL(/\/tasks\/.+/);

  await page.getByLabel('New subtask title').fill('Validate audit timeline entry');
  await page.getByRole('button', { name: /Add Subtask/i }).click();
  await expect(page.getByText('Validate audit timeline entry')).toBeVisible();

  await page.getByRole('button', { name: 'Move to TODO' }).click();
  await expect(page.getByText('TODO', { exact: true }).first()).toBeVisible();

  await page.getByLabel('Task comment content').fill('SOP verified for Phase 1.3 E2E.');
  await page.getByRole('button', { name: /Post Comment/i }).click();
  await expect(page.getByText('SOP verified for Phase 1.3 E2E.')).toBeVisible();

  // Scenario F: File upload & rejection of disallowed executable extension
  const fileInput = page.getByLabel('Upload deliverable file');
  await fileInput.setInputFiles({
    name: 'bad.exe',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('MZ\x90\x00')
  });
  await expect(page.getByRole('alert')).toBeVisible();

  await fileInput.setInputFiles({
    name: 'sop-deliverable.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('CH AI CORPORATION Phase 1.3 SOP Deliverable\n')
  });
  await expect(page.getByText('sop-deliverable.txt', { exact: true })).toBeVisible();

  await page.reload();
  await expect(page.getByText('SOP verified for Phase 1.3 E2E.')).toBeVisible();
  await expect(page.getByText('sop-deliverable.txt', { exact: true })).toBeVisible();

  // Scenario C: Department Workspace 6 tabs
  await nav.getByRole('link', { name: 'Departments', exact: true }).click();
  await page.getByRole('link', { name: 'Creative & Media' }).click();
  await expect(page.getByRole('tab', { name: 'Overview' })).toBeVisible();
  await page.getByRole('tab', { name: 'Projects' }).click();
  await expect(page.getByText('Phase 1.3 E2E Operations Updated')).toBeVisible();
  await page.getByRole('tab', { name: 'AI Workforce' }).click();
  await expect(page.getByText('CONFIGURED').first()).toBeVisible();

  // Scenario D: Executive Dashboard real counts
  await nav.getByRole('link', { name: 'Executive Dashboard', exact: true }).click();
  await expect(page.getByText('1 Total').first()).toBeVisible();
  await expect(page.getByText('2 Total')).toBeVisible();

  // Scenario E: Recipient logs in, views private Notification Bell, marks read
  await page.getByRole('button', { name: /Sign Out/i }).click();
  await expect(page).toHaveURL(/\/login$/);

  await page.getByLabel('Corporate Email').fill(EMP_EMAIL);
  await page.getByLabel('Password').fill(EMP_PASSWORD);
  await page.locator('form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/$/);

  const badge = page.getByTestId('unread-notification-badge');
  await expect(badge).toBeVisible();
  await page.getByRole('button', { name: /Notifications/i }).click();
  await page.getByRole('button', { name: /Mark all read/i }).click();
  await expect(badge).toBeHidden();
});
