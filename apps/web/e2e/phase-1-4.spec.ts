import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const OWNER_EMAIL = process.env.E2E_OWNER_EMAIL ?? 'e2e.owner@corp.local';
const OWNER_PASSWORD = process.env.E2E_OWNER_PASSWORD ?? 'E2EOwnerPassword!2026';
const EMP_EMAIL = process.env.E2E_EMP_EMAIL ?? 'e2e.employee@corp.local';
const EMP_PASSWORD = process.env.E2E_EMP_PASSWORD ?? 'E2EEmployeePass!2026';

interface AxeFindingSummary {
  screen: string;
  id: string;
  impact: string | null | undefined;
  help: string;
  nodesCount: number;
  sampleTargets: string[];
}

async function signIn(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('Corporate Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.locator('form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/($|hq)/);
}

async function scanAxeScreen(page: Page, screen: string, findings: AxeFindingSummary[]) {
  await page.waitForTimeout(200);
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

test('Phase 1.4 Scenarios A-E & H: Overview, Department Inspector, Mode Sync, Isolation, Status & Lazy Telemetry', async ({
  page
}) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  // Scenario H (Part 1): Workspace entry must load 0 Three.js / VirtualHQCanvas chunks
  await signIn(page, OWNER_EMAIL, OWNER_PASSWORD);
  await expect(page.getByRole('heading', { name: 'Executive Dashboard' })).toBeVisible();

  const initialResources = await page.evaluate(() =>
    performance.getEntriesByType('resource').map((entry) => entry.name)
  );
  const preloadedHqChunks = initialResources.filter(
    (name) => name.includes('VirtualHQCanvas') || name.includes('HeadquartersPage')
  );
  expect(preloadedHqChunks).toHaveLength(0);

  // Scenario A: Open Virtual Headquarters & verify real building floors
  const navStart = Date.now();
  await page.getByRole('button', { name: 'Virtual HQ mode' }).click();
  await expect(page).toHaveURL(/\/hq$/);
  await expect(page.getByRole('heading', { name: /Virtual Headquarters/i })).toBeVisible();

  // Wait for 3D canvas or accessible 2D fallback to settle
  const fallbackVisible = await page
    .getByTestId('hq-2d-fallback')
    .isVisible()
    .catch(() => false);
  const canvasLocator = page.locator('canvas');
  if (!fallbackVisible) {
    await expect(canvasLocator).toBeVisible({ timeout: 15_000 });
  }
  const hqReadyMs = Date.now() - navStart;

  const hqResources = await page.evaluate(() =>
    performance.getEntriesByType('resource').map((entry) => entry.name)
  );
  const loadedHeadquartersPageChunk = hqResources.some((name) =>
    name.includes('HeadquartersPage')
  );
  expect(loadedHeadquartersPageChunk).toBe(true);

  const floorNav = page.getByRole('navigation', { name: 'Headquarters Floors Navigation' });
  await expect(floorNav.getByRole('button', { name: /F10.*Executive Management/i })).toBeVisible();
  await expect(
    floorNav.getByRole('button', { name: /F9.*(Reserved Future Floor|Legal Ops E2E)/i })
  ).toBeVisible();
  await expect(floorNav.getByRole('button', { name: /F8.*Creative & Media/i })).toBeVisible();
  await expect(floorNav.getByRole('button', { name: /F7.*Marketing/i })).toBeVisible();
  await expect(floorNav.getByRole('button', { name: /F1.*Customer Service/i })).toBeVisible();
  await expect(floorNav.getByRole('button', { name: /B1.*Infrastructure/i })).toBeVisible();

  // Capture actual WebGL / scene telemetry badge if 3D mode rendered
  const telemetryBadgeText = await page
    .locator('text=/\\d+ calls · \\d+ tris/')
    .textContent()
    .catch(() => null);

  console.log(
    'HQ_E2E_TELEMETRY_JSON:' +
      JSON.stringify({
        hqReadyMs,
        fallbackActive: fallbackVisible,
        lazyChunkLoaded: hqResources.filter(
          (n) => n.includes('VirtualHQCanvas') || n.includes('HeadquartersPage')
        ),
        sceneMetricsBadge: telemetryBadgeText
      })
  );

  // Inspect F10 Executive Zone (Human Executives + EXEC-* static blueprints) & B1 Admin
  await floorNav.getByRole('button', { name: /F10.*Executive Management/i }).click();
  const execInspector = page.getByRole('region', { name: 'Executive Floor Inspector' });
  await expect(execInspector).toBeVisible();
  await expect(execInspector.getByText('EXEC-CEO')).toBeVisible();

  await floorNav.getByRole('button', { name: /B1.*Infrastructure/i }).click();
  const b1Inspector = page.getByRole('region', { name: 'Infrastructure Basement Inspector' });
  await expect(b1Inspector).toBeVisible();
  await expect(b1Inspector.getByText(/PostgreSQL 18/i).first()).toBeVisible();

  // Scenario B: Select Marketing (F7), verify real backend summary, jump to Department Workspace
  await floorNav.getByRole('button', { name: /F7.*Marketing/i }).click();
  const inspector = page.getByRole('region', { name: 'Department Inspector' });
  await expect(inspector).toBeVisible();
  await expect(inspector.getByText('Marketing', { exact: true }).first()).toBeVisible();
  await expect(inspector.getByText(/F7 · DEPT-MARKETING/)).toBeVisible();

  const workspaceBtn = inspector.getByRole('button', { name: /Open Department Workspace/i });
  await expect(workspaceBtn).toBeVisible();
  await workspaceBtn.click();
  await expect(page).toHaveURL(/\/departments\/.+/);
  const marketingUrl = page.url();
  await expect(page.getByRole('heading', { name: /Marketing/i })).toBeVisible();

  // Scenario C: ModeSwitcher context preservation & defaultStartupMode persistence
  await page.getByRole('button', { name: 'Virtual HQ mode' }).click();
  await expect(page).toHaveURL(/\/hq\?departmentId=.+/);
  await expect(inspector.getByText(/F7 · DEPT-MARKETING/)).toBeVisible();

  await page.getByRole('button', { name: 'Workspace mode' }).click();
  await expect(page).toHaveURL(marketingUrl);

  // Enable defaultStartupMode = VIRTUAL_HQ in Preferences and verify `/` startup route
  const nav = page.getByRole('navigation', { name: 'Primary Navigation' });
  await nav.getByRole('link', { name: 'Preferences', exact: true }).click();
  await expect(page).toHaveURL(/\/preferences$/);
  await page.locator('#pref-startup').selectOption('VIRTUAL_HQ');
  await page.getByRole('button', { name: /Save Preferences/i }).click();
  await expect(page.getByText('Preferences persisted in PostgreSQL.')).toBeVisible();

  await page.goto('/');
  await expect(page).toHaveURL(/\/hq$/);

  // Restore clean startup preference for downstream checks
  await nav.getByRole('link', { name: 'Preferences', exact: true }).click();
  await page.locator('#pref-startup').selectOption('ENTERPRISE_WORKSPACE');
  await page.locator('#pref-interface').selectOption('ENTERPRISE_WORKSPACE');
  await page.getByRole('button', { name: /Save Preferences/i }).click();
  await expect(page.getByText('Preferences persisted in PostgreSQL.')).toBeVisible();

  // Scenario E: Operational status transition (create overdue task in MKT -> ATTENTION_REQUIRED -> DONE)
  await nav.getByRole('link', { name: 'Projects', exact: true }).click();
  await page.getByRole('button', { name: /New Project/i }).click();
  await page.getByLabel('Project Code').fill('PRJ_HQ_MKT_01');
  await page.getByLabel('Department').selectOption({ label: 'Floor 7 — Marketing' });
  await page.getByLabel('Project Name').fill('HQ Operational Signal Project');
  await page.getByLabel('Executive Summary').fill('Verify HQ floor attention indicator');
  await page.getByRole('button', { name: /Create Project/i }).click();
  await expect(page).toHaveURL(/\/projects\/.+/);

  await page.getByRole('tab', { name: 'tasks' }).click();
  await page.getByRole('button', { name: /Add Task/i }).click();
  await page.getByLabel('Task Title').fill('Overdue HQ Verification Task');
  await page.getByRole('dialog').getByRole('button', { name: /^Create Task$/i }).click();
  await page.getByRole('link', { name: 'Overdue HQ Verification Task' }).click();
  await expect(page).toHaveURL(/\/tasks\/.+/);

  // Set overdue due date & move task to IN_PROGRESS
  await page.locator('#task-due-input').fill('2025-01-15');
  await page.getByRole('button', { name: /Save Task/i }).click();
  await expect(page.getByText('Task saved.')).toBeVisible();
  await page.getByRole('button', { name: 'Move to TODO' }).click();
  await expect(page.getByRole('button', { name: 'Move to IN_PROGRESS' })).toBeVisible();
  await page.getByRole('button', { name: 'Move to IN_PROGRESS' }).click();
  await expect(page.getByRole('button', { name: 'Move to DONE' })).toBeVisible();
  const overdueTaskUrl = page.url();

  // Verify F7 Marketing turns ATTENTION_REQUIRED with Attention badge
  await page.getByRole('button', { name: 'Virtual HQ mode' }).click();
  await expect(page).toHaveURL(/\/hq/);
  await floorNav.getByRole('button', { name: /F7.*Marketing/i }).click();
  await expect(inspector.getByText('Attention')).toBeVisible();

  // Mark task DONE and confirm overdue alert clears in HQ after Refresh
  await page.goto(overdueTaskUrl);
  await page.getByRole('button', { name: 'Move to DONE' }).click();
  await expect(page.getByText('DONE', { exact: true }).first()).toBeVisible();

  await page.getByRole('button', { name: 'Virtual HQ mode' }).click();
  await expect(page).toHaveURL(/\/hq/);
  await page.getByRole('button', { name: /^Refresh$/i }).click();
  await floorNav.getByRole('button', { name: /F7.*Marketing/i }).click();
  await expect(inspector.getByText('Attention')).not.toBeVisible();

  // Scenario D: Employee permission & B1 restriction check
  await page.getByRole('button', { name: /Sign Out/i }).click();
  await expect(page).toHaveURL(/\/login$/);
  await signIn(page, EMP_EMAIL, EMP_PASSWORD);
  await page.getByRole('button', { name: 'Virtual HQ mode' }).click();
  await expect(page).toHaveURL(/\/hq/);
  await floorNav.getByRole('button', { name: /B1.*Infrastructure/i }).click();
  await expect(
    b1Inspector.getByText(/restricted to Company Owner and Organization Administrators/i)
  ).toBeVisible();

  // Verify Canvas unmount cleanly when leaving /hq (Scenario H hygiene)
  await page.getByRole('button', { name: 'Workspace mode' }).click();
  await expect(page).toHaveURL(/\/$/);
  expect(pageErrors).toEqual([]);
});

test('Phase 1.4 Scenarios F & G: Accessibility (Light/Dark/ReducedMotion/Mobile) & WebGL Fallback Simulation', async ({
  browser
}) => {
  test.setTimeout(90_000);
  const findings: AxeFindingSummary[] = [];

  // Scenario F: Full Accessibility verification on Light, Dark, Reduced Motion, Mobile
  const context = await browser.newContext();
  const page = await context.newPage();
  const a11yPageErrors: string[] = [];
  page.on('pageerror', (err) => a11yPageErrors.push(err.message));

  await signIn(page, OWNER_EMAIL, OWNER_PASSWORD);
  await page.goto('/hq');
  await expect(page.getByRole('heading', { name: /Virtual Headquarters/i })).toBeVisible();

  // Keyboard navigation on FloorNavigation + Escape closing Inspector
  const floorNav = page.getByRole('navigation', { name: 'Headquarters Floors Navigation' });
  const navF10 = floorNav.getByRole('button', { name: /F10.*Executive Management/i });
  await navF10.focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('region', { name: 'Department Inspector' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('region', { name: 'Department Inspector' })).not.toBeVisible();

  // Light Mode + Open Marketing Inspector scan
  await page.evaluate(() => document.documentElement.classList.remove('dark'));
  await page.waitForTimeout(250);
  await floorNav.getByRole('button', { name: /F7.*Marketing/i }).click();
  await expect(page.getByRole('region', { name: 'Department Inspector' })).toBeVisible();
  await scanAxeScreen(page, 'Virtual HQ (Light Mode + Inspector)', findings);

  // Dark Mode scan
  await page.evaluate(() => document.documentElement.classList.add('dark'));
  await page.waitForTimeout(250);
  await scanAxeScreen(page, 'Virtual HQ (Dark Mode + Inspector)', findings);

  // Reduced Motion -> automatic 2D accessible fallback
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await expect(page.getByTestId('hq-2d-fallback')).toBeVisible();
  await scanAxeScreen(page, 'Virtual HQ (Reduced Motion 2D Fallback)', findings);

  // Mobile Viewport -> accessible layout
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(page.getByTestId('hq-2d-fallback')).toBeVisible();
  await scanAxeScreen(page, 'Virtual HQ (Mobile 390x844)', findings);

  await context.close();

  // Scenario G: WebGL Failure Simulation (mock WebGL2 & WebGL context returning null)
  const webglFailContext = await browser.newContext();
  const failPage = await webglFailContext.newPage();
  const failPageErrors: string[] = [];
  failPage.on('pageerror', (err) => failPageErrors.push(err.message));

  await failPage.addInitScript(() => {
    const origGetContext = HTMLCanvasElement.prototype.getContext;
    // @ts-expect-error Intentional E2E WebGL context failure test hook
    HTMLCanvasElement.prototype.getContext = function (type: string, ...args: unknown[]) {
      if (type === 'webgl2' || type === 'webgl' || type === 'experimental-webgl') {
        return null;
      }
      return origGetContext.apply(this, [type, ...args] as never);
    };
  });

  await signIn(failPage, OWNER_EMAIL, OWNER_PASSWORD);
  await failPage.goto('/hq');
  await expect(failPage.getByTestId('hq-2d-fallback')).toBeVisible();

  const failFloorNav = failPage.getByRole('navigation', {
    name: 'Headquarters Floors Navigation'
  });
  await failFloorNav.getByRole('button', { name: /F7.*Marketing/i }).click();
  await expect(failPage.getByRole('region', { name: 'Department Inspector' })).toBeVisible();
  await failPage
    .getByRole('region', { name: 'Department Inspector' })
    .getByRole('button', { name: /Open Department Workspace/i })
    .click();
  await expect(failPage).toHaveURL(/\/departments\/.+/);
  await scanAxeScreen(failPage, 'Virtual HQ (Simulated WebGL Failure)', []);
  expect(failPageErrors).toEqual([]);
  await webglFailContext.close();

  console.log('HQ_AXE_FINDINGS_JSON:' + JSON.stringify(findings));
  const blockingViolations = findings.filter(
    (f) => f.impact === 'critical' || f.impact === 'serious'
  );
  expect(blockingViolations).toEqual([]);
  expect(a11yPageErrors).toEqual([]);
});
