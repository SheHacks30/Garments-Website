import { test } from '@playwright/test';

test('login left brand placement', async ({ page }) => {
  await page.goto('/login');
  await page.waitForTimeout(1000);
  await page.screenshot({ path: 'screenshots/login-left-brand.png', timeout: 60000, animations: 'disabled' });
});
