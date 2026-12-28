import { test, expect } from '@playwright/test';

test('fabric 3D drape opens from the cloth drawer', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/login');
  await page.locator('input[type="email"]').fill('owner@automora.house');
  await page.locator('input[type="password"]').fill('Automora@2026');
  await page.getByRole('button', { name: /enter the house/i }).click();
  await page.waitForURL(/\/dashboard/);
  await page.goto('/fabrics');
  await page.locator('.fabric-card').first().click();
  const drawer = page.locator('.drawer');
  await expect(drawer).toBeVisible();
  await drawer.getByRole('button', { name: /3d drape/i }).click();
  const dialog = page.getByRole('dialog', { name: /cloth in three dimensions/i });
  await expect(dialog).toBeVisible({ timeout: 20000 });
  await expect(dialog.locator('canvas')).toHaveCount(1, { timeout: 20000 });
  await page.waitForTimeout(1200);
  await dialog.getByRole('button', { name: /back to the photograph/i }).click();
  await expect(dialog).toBeHidden();
});
