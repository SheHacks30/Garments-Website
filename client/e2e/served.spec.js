import { test, expect } from '@playwright/test';

test('production build is served by Express with SPA fallback', async ({ page }) => {
  test.setTimeout(90_000);
  const serverErrors = [];
  page.on('response', (response) => {
    if (response.status() >= 500) serverErrors.push(`${response.status()} ${response.url()}`);
  });
  await page.goto('http://localhost:5000/login');
  await page.locator('input[type="email"]').fill('owner@automora.house');
  await page.locator('input[type="password"]').fill('Automora@2026');
  await page.getByRole('button', { name: /enter the house/i }).click();
  await expect(page).toHaveURL(/localhost:5000\/dashboard/, { timeout: 20_000 });
  await expect(page.locator('.dashboard-head h1')).toBeVisible();
  await page.goto('http://localhost:5000/tailoring');
  await expect(page.locator('.page-header h1')).toBeVisible();
  expect(serverErrors).toEqual([]);
});
