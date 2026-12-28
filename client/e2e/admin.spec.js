import { test, expect } from '@playwright/test';

async function signIn(page) {
  await page.goto('/login');
  await page.locator('input[type="email"]').fill('owner@automora.house');
  await page.locator('input[type="password"]').fill('Automora@2026');
  await page.getByRole('button', { name: /enter the house/i }).click();
  await expect(page.locator('.shell')).toBeVisible({ timeout: 20_000 });
}

test('staff, roles, closing and supplier payment can be written', async ({ page }) => {
  test.setTimeout(180_000);
  await signIn(page);
  const stamp = Date.now().toString().slice(-6);
  const email = `qa.staff.${stamp}@example.com`;
  const name = `Qa Staff ${stamp}`;

  await page.goto('/users');
  await page.locator('.page-header__actions').getByRole('button', { name: /add staff/i }).click();
  const userDialog = page.getByRole('dialog', { name: /add a staff account/i });
  await userDialog.getByLabel(/full name/i).fill(name);
  await userDialog.getByLabel(/^email/i).fill(email);
  await userDialog.getByLabel(/^phone/i).fill('9820000001');
  await userDialog.getByLabel(/^role/i).selectOption('sales');
  await userDialog.getByLabel(/initial password/i).fill('Automora@2026');
  await userDialog.getByRole('button', { name: /create account/i }).click();
  await expect(page.getByText('Staff record saved')).toBeVisible({ timeout: 20_000 });
  const row = page.locator('.table tbody tr', { hasText: email });
  await expect(row).toBeVisible();
  await row.getByRole('button', { name: /^edit$/i }).click();
  const editDialog = page.getByRole('dialog', { name: /edit staff account/i });
  await editDialog.getByRole('checkbox').uncheck();
  await editDialog.getByRole('button', { name: /save account/i }).click();
  await expect(page.getByText('Staff record saved').last()).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.table tbody tr', { hasText: email }).getByText('Inactive')).toBeVisible();

  await page.getByRole('tab', { name: /roles & permissions/i }).click();
  const managerCard = page.locator('.role-card').filter({ has: page.getByRole('heading', { name: 'Manager', exact: true }) });
  await managerCard.getByRole('button', { name: /^edit$/i }).click();
  const roleDialog = page.getByRole('dialog', { name: /^edit manager$/i });
  await roleDialog.getByLabel(/maximum discount/i).fill('26');
  await roleDialog.getByRole('button', { name: /save permissions/i }).click();
  await expect(page.getByText('Role updated')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.role-card').filter({ has: page.getByRole('heading', { name: 'Manager', exact: true }) }).getByText('26%')).toBeVisible();

  await page.goto('/finance');
  await page.getByRole('tab', { name: /payables/i }).click();
  const pay = page.getByRole('button', { name: /pay supplier/i }).first();
  if (await pay.isVisible().catch(() => false)) {
    await pay.click();
    const payDialog = page.getByRole('dialog', { name: /pay supplier/i });
    await payDialog.getByLabel(/amount/i).fill('1');
    await payDialog.getByRole('button', { name: /post payment/i }).click();
    await expect(page.getByText('Supplier payment posted')).toBeVisible({ timeout: 20_000 });
  }

  await page.getByRole('tab', { name: /daily close/i }).click();
  await page.locator('.page-header__actions').getByRole('button', { name: /close day/i }).click();
  const closingDialog = page.getByRole('dialog', { name: /close the day/i });
  await closingDialog.getByLabel(/counted cash/i).fill('1000');
  await closingDialog.getByRole('button', { name: /post closing/i }).click();
  await expect(page.getByText('Day closed')).toBeVisible({ timeout: 20_000 });
});
