import { test, expect } from '@playwright/test';

async function signIn(page) {
  await page.goto('/login');
  await page.locator('input[type="email"]').fill('owner@automora.house');
  await page.locator('input[type="password"]').fill('Automora@2026');
  await page.getByRole('button', { name: /enter the house/i }).click();
  await expect(page.locator('.shell')).toBeVisible({ timeout: 20_000 });
}

test('settings, supplier, purchase order and cloth roll can be written', async ({ page }) => {
  test.setTimeout(240_000);
  await signIn(page);
  const stamp = Date.now().toString().slice(-6);

  await page.goto('/settings');
  await page.locator('.settings-nav').getByRole('button', { name: /billing & tax/i }).click();
  const footer = page.getByLabel(/invoice footer/i);
  const original = await footer.inputValue();
  await footer.fill(`${original} QA ${stamp}`);
  await page.getByRole('button', { name: /save configuration/i }).first().click();
  await expect(page.getByText('House configuration saved')).toBeVisible({ timeout: 20_000 });
  await page.locator('.settings-nav').getByRole('button', { name: /billing & tax/i }).click();
  await expect(page.getByLabel(/invoice footer/i)).toHaveValue(`${original} QA ${stamp}`);

  await page.goto('/procurement');
  await page.getByRole('tab', { name: /^suppliers$/i }).click();
  await page.locator('.page-header__actions').getByRole('button', { name: /supplier/i }).click();
  const supplierDialog = page.getByRole('dialog', { name: /add a supplier/i });
  await supplierDialog.getByLabel(/supplier name/i).fill(`QA Textiles ${stamp}`);
  await supplierDialog.getByLabel(/mobile/i).fill('9820000000');
  await supplierDialog.getByLabel(/city/i).fill('Mumbai');
  await supplierDialog.getByRole('button', { name: /add supplier/i }).click();
  await expect(page.getByText('Supplier saved')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.table', { hasText: `QA Textiles ${stamp}` }).first()).toBeVisible();

  await page.getByRole('tab', { name: /purchase orders/i }).click();
  await page.getByRole('button', { name: /new purchase order/i }).click();
  const poDialog = page.getByRole('dialog', { name: /raise a purchase order/i });
  const supplierSelect = poDialog.getByLabel(/^supplier/i);
  const supplierValue = await supplierSelect.locator('option', { hasText: `QA Textiles ${stamp}` }).getAttribute('value');
  await supplierSelect.selectOption(supplierValue);
  await poDialog.getByLabel(/^product/i).selectOption({ index: 1 });
  await poDialog.getByLabel(/^variant/i).selectOption({ index: 1 });
  await poDialog.getByLabel(/^quantity/i).fill('2');
  await poDialog.getByLabel(/unit cost/i).fill('100');
  await poDialog.getByRole('button', { name: /raise order/i }).click();
  await expect(page.getByText('Purchase order raised')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.drawer')).toBeVisible();
  await page.locator('.drawer').getByRole('button', { name: /receive goods/i }).click();
  const receiveDialog = page.getByRole('dialog', { name: /receive goods/i });
  await receiveDialog.getByRole('button', { name: /post receipt/i }).click();
  await expect(page.getByText('Goods received')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.drawer').getByText('Received', { exact: true }).first()).toBeVisible({ timeout: 20_000 });
  await page.locator('.drawer .icon-button').click();

  await page.goto('/fabrics');
  await page.locator('.fabric-card', { hasText: 'Ivory Egyptian Cotton' }).first().click();
  const drawer = page.locator('.drawer');
  await expect(drawer).toBeVisible();
  await drawer.getByRole('button', { name: /receive roll/i }).click();
  const rollDialog = page.getByRole('dialog', { name: /receive a roll/i });
  await rollDialog.getByLabel(/roll number/i).fill(`QA-ROLL-${stamp}`);
  await rollDialog.getByLabel(/lot number/i).fill(`QA-LOT-${stamp}`);
  await rollDialog.getByLabel(/metres received/i).fill('5');
  await rollDialog.getByRole('button', { name: /receive roll/i }).click();
  await expect(page.getByText('Roll received')).toBeVisible({ timeout: 20_000 });
  await expect(drawer.getByText(`QA-ROLL-${stamp}`).first()).toBeVisible();
  await drawer.getByRole('button', { name: /record use/i }).first().click();
  const useDialog = page.getByRole('dialog', { name: /record cloth use/i });
  await useDialog.locator('input[type="number"]').fill('0.1');
  await useDialog.getByRole('button', { name: /record use/i }).click();
  await expect(page.getByText('Cloth use recorded')).toBeVisible({ timeout: 20_000 });
});
