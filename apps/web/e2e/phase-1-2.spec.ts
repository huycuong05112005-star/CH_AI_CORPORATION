import { expect, test } from '@playwright/test';

const E2E_EMAIL = process.env.E2E_OWNER_EMAIL ?? 'e2e.owner@corp.local';
const E2E_PASSWORD = process.env.E2E_OWNER_PASSWORD ?? 'E2EOwnerPassword!2026';

test('Phase 1.2 complete operator flow in real Chromium browser', async ({ page }) => {
  const nav = page.getByRole('navigation', { name: 'Primary Navigation' });

  // 1. Public telemetry & unauthenticated redirect to /login
  await page.goto('/system-status');
  await expect(page.getByText('pgvector: enabled')).toBeVisible();

  await page.goto('/');
  await expect(page).toHaveURL(/\/login$/);

  // 2. Real login -> Executive Overview
  await page.getByLabel('Corporate Email').fill(E2E_EMAIL);
  await page.getByLabel('Password').fill(E2E_PASSWORD);
  await page.locator('form button[type="submit"]').click();

  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: 'Executive Dashboard' })).toBeVisible();
  await expect(page.getByText('Software & IT')).toBeVisible();

  // 3. Organization Settings update + reload persistence (verifies refresh cookie hydration)
  await nav.getByRole('link', { name: 'Organization', exact: true }).click();
  await expect(page).toHaveURL(/\/organization$/);
  await page.getByLabel('Branding Tagline').fill('Playwright E2E Verified Corporate AI');
  await page.getByRole('button', { name: /Save Organization Settings/i }).click();
  await expect(page.getByText('Organization settings saved to PostgreSQL.')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Branding Tagline')).toHaveValue(
    'Playwright E2E Verified Corporate AI'
  );

  // 4. Departments management: create 9th, inspect details
  await nav.getByRole('link', { name: 'Departments', exact: true }).click();
  await expect(page).toHaveURL(/\/departments$/);
  await page.getByRole('button', { name: /New Department/i }).click();
  await page.getByLabel('Department Code').fill('LEGAL_OPS_E2E');
  await page.getByLabel('Department Name').fill('Legal Ops E2E');
  await page.getByRole('button', { name: /^Create Department$/i }).click();
  await expect(page.getByText('Legal Ops E2E')).toBeVisible();

  await page.getByRole('link', { name: 'Legal Ops E2E' }).click();
  await expect(page).toHaveURL(/\/departments\/.+/);
  await expect(page.getByRole('heading', { name: 'Legal Ops E2E' })).toBeVisible();

  // 5. AI Workforce Registry: create agent, inspect, update to v2
  await nav.getByRole('link', { name: 'AI Workforce', exact: true }).click();
  await expect(page).toHaveURL(/\/workforce$/);
  await expect(page.getByText('AI Chief Executive Officer')).toBeVisible();
  await page.getByRole('button', { name: /Register AI Agent/i }).click();
  await page.getByLabel('Agent Code').fill('E2E_QA_BOT');
  await page.getByLabel('Display Name').fill('E2E QA Specialist');
  await page.getByLabel('Job Title').fill('Automated Verification Specialist');
  await page.getByRole('dialog').getByRole('button', { name: /^Register AI Agent$/i }).click();

  await page.getByLabel('Search AI agents').fill('E2E_QA_BOT');
  await expect(page.getByText('E2E QA Specialist')).toBeVisible();
  await page.getByRole('link', { name: 'E2E QA Specialist' }).click();
  await expect(page).toHaveURL(/\/workforce\/.+/);
  await expect(page.getByText('Current Version v1')).toBeVisible();

  await page.getByLabel('Change Reason (for Version Snapshot)').fill('E2E update verification');
  await page.getByRole('button', { name: /Save Configuration/i }).click();
  await expect(page.getByText('Current Version v2')).toBeVisible();

  // 6. User Preferences persistence + theme class verification across reload
  await nav.getByRole('link', { name: 'Preferences', exact: true }).click();
  await expect(page).toHaveURL(/\/preferences$/);
  await page.getByLabel('Color Theme').selectOption('DARK');
  await page.getByRole('button', { name: /Save Preferences/i }).click();
  await expect(page.getByText('Preferences persisted in PostgreSQL.')).toBeVisible();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.reload();
  await expect(page.locator('html')).toHaveClass(/dark/);

  // 7. Audit Logs verification
  await nav.getByRole('link', { name: 'Security & Audit', exact: true }).click();
  await expect(page).toHaveURL(/\/audit$/);
  await expect(page.getByText('AUTH_LOGIN_SUCCESS').first()).toBeVisible();

  // 8. Sign Out clears session and enforces protected route guard
  await page.getByRole('button', { name: /Sign Out/i }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto('/');
  await expect(page).toHaveURL(/\/login$/);
});
