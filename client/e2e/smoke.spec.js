import { test, expect } from '@playwright/test';

const PAGES = [
  ['/dashboard', 'Dashboard'],
  ['/products', 'Catalogue'],
  ['/pos', 'Point of sale'],
  ['/invoices', 'Invoices'],
  ['/customers', 'Clients'],
  ['/measurements', 'Measurements'],
  ['/appointments', 'Appointments'],
  ['/tailoring', 'Bespoke'],
  ['/production', 'Production'],
  ['/fabrics', 'Cloth'],
  ['/inventory', 'Inventory'],
  ['/procurement', 'Procurement'],
  ['/finance', 'Finance'],
  ['/reports', 'Reports'],
  ['/notifications', 'Notifications'],
  ['/users', 'Staff'],
  ['/audit', 'Audit'],
  ['/settings', 'House settings'],
];

test('owner can sign in and read every screen', async ({ page }) => {
  test.setTimeout(120_000);
  const consoleErrors = [];
  const pageErrors = [];
  const serverErrors = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => pageErrors.push(error.message));
  page.on('response', (response) => {
    if (response.status() >= 500) serverErrors.push(`${response.status()} ${response.url()}`);
  });

  await page.goto('/login');
  await expect(page.getByRole('button', { name: /enter the house/i })).toBeVisible();
  await page.locator('input[type="email"]').fill('owner@automora.house');
  await page.locator('input[type="password"]').fill('Automora@2026');
  await page.getByRole('button', { name: /enter the house/i }).click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 20_000 });
  await expect(page.locator('.dashboard-head h1')).toBeVisible();

  for (const [path, label] of PAGES) {
    await page.goto(path);
    await expect(page.locator('.page'), { message: `Page shell missing on ${path}` }).toBeVisible();
    const headerSelector = path === '/dashboard' ? '.dashboard-head' : '.page-header';
    await expect(page.locator(headerSelector).first(), { message: `Page header missing on ${path}` }).toBeVisible();
    await page.waitForLoadState('networkidle');
    const body = await page.locator('body').innerText();
    expect(body, `Unexpected error copy on ${path}`).not.toContain('Something interrupted the house');
    expect(body, `Unexpected 404 on ${path}`).not.toContain('No such room');
    expect(label.length).toBeGreaterThan(0);
  }

  expect(pageErrors, `Page errors: ${pageErrors.join('\n')}`).toEqual([]);
  expect(serverErrors, `Server errors: ${serverErrors.join('\n')}`).toEqual([]);
  const actionable = consoleErrors.filter((entry) => !/favicon|manifest|service worker|Workbox|Failed to load resource: the server responded with a status of (401|404)/i.test(entry));
  expect(actionable, `Console errors: ${actionable.join('\n')}`).toEqual([]);
});
