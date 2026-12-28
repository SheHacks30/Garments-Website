import { test, expect } from '@playwright/test';

test('product photography and catalogue edit can be written', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('/login');
  await page.locator('input[type="email"]').fill('owner@automora.house');
  await page.locator('input[type="password"]').fill('Automora@2026');
  await page.getByRole('button', { name: /enter the house/i }).click();
  await page.waitForURL(/\/dashboard/);
  await page.goto('/products');
  await page.locator('.page-header__actions').getByRole('button', { name: /add a piece/i }).click();
  const dialog = page.getByRole('dialog', { name: /add a piece to the catalogue/i });
  const stamp = Date.now().toString().slice(-6);
  await dialog.getByLabel(/piece name/i).fill(`QA Photographed Shirt ${stamp}`);
  await dialog.getByLabel(/house code/i).fill(`QA-PH-${stamp}`);
  await dialog.getByLabel(/^category/i).fill('Shirts');
  await dialog.getByLabel(/product photograph/i).fill('/images/products/oxford.jpg');
  await dialog.getByLabel(/^size/i).fill('M');
  await dialog.getByLabel(/^colour/i).fill('Ivory');
  await dialog.getByLabel(/cost/i).fill('1000');
  await dialog.getByLabel(/retail/i).fill('2000');
  await dialog.getByLabel(/opening stock/i).fill('2');
  await dialog.getByRole('button', { name: /create piece/i }).click();
  await expect(page).toHaveURL(/\/products\/[a-f0-9]{24}$/, { timeout: 20_000 });
  await expect(page.locator('.product-gallery__main img')).toHaveAttribute('src', /\/images\/products\/oxford\.jpg/);
  await expect(page.locator('.product-summary h1')).toContainText(`QA Photographed Shirt ${stamp}`);

  await page.getByRole('button', { name: /^edit$/i }).first().click();
  const editDialog = page.getByRole('dialog', { name: /edit the piece/i });
  await editDialog.getByLabel(/^name/i).fill(`QA Photographed Shirt ${stamp} Edited`);
  await editDialog.getByRole('button', { name: /save changes/i }).click();
  await expect(page.locator('.product-summary h1')).toContainText('Edited', { timeout: 20_000 });
});
