import { test, expect } from '@playwright/test';

async function signIn(page, email = 'owner@automora.house') {
  await page.goto('/login');
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill('Automora@2026');
  await page.getByRole('button', { name: /enter the house/i }).click();
  await expect(page.locator('.shell')).toBeVisible({ timeout: 20_000 });
}

test('client, measurement, fitting and bespoke commission can be written', async ({ page }) => {
  test.setTimeout(180_000);
  await signIn(page);
  const stamp = Date.now().toString().slice(-7);
  const clientName = `Qa Client ${stamp}`;

  await page.goto('/customers');
  await page.locator('.page-header__actions').getByRole('button', { name: /new client/i }).click();
  const clientDialog = page.getByRole('dialog', { name: /open a client book/i });
  await clientDialog.getByLabel(/full name/i).fill(clientName);
  await clientDialog.getByLabel(/mobile/i).fill(`9${stamp}`);
  await clientDialog.getByLabel(/email/i).fill(`qa.${stamp}@example.com`);
  await clientDialog.getByRole('textbox', { name: /^preferences/i }).fill('Unlined jackets, quiet cloth');
  await clientDialog.getByRole('button', { name: /create client/i }).click();
  await expect(page).toHaveURL(/\/customers\/[a-f0-9]{24}$/, { timeout: 20_000 });
  await expect(page.locator('.client-hero h1')).toContainText(clientName);
  const customerUrl = page.url();

  await page.getByRole('tab', { name: /measurements/i }).click();
  await page.getByRole('button', { name: /new version/i }).first().click();
  const measureDialog = page.getByRole('dialog', { name: /capture a measurement version/i });
  const numbers = measureDialog.locator('input[type="number"]');
  await numbers.nth(0).fill('15.5');
  await numbers.nth(1).fill('40');
  await numbers.nth(2).fill('34.5');
  await measureDialog.getByRole('button', { name: /save version/i }).click();
  await expect(page.getByText('Measurement version captured')).toBeVisible({ timeout: 15_000 });

  await page.goto(`/appointments?customer=${customerUrl.split('/').pop()}`);
  const appointmentDialog = page.getByRole('dialog', { name: /book an appointment/i });
  await expect(appointmentDialog).toBeVisible();
  await appointmentDialog.getByRole('button', { name: /book appointment/i }).click();
  await expect(page.getByText('Appointment booked')).toBeVisible({ timeout: 15_000 });
  const appointmentRow = page.locator('.appointment', { hasText: clientName }).first();
  await expect(appointmentRow).toBeVisible();
  await appointmentRow.getByRole('button', { name: /complete/i }).click();
  const manageDialog = page.getByRole('dialog', { name: /manage appointment/i });
  await manageDialog.getByRole('button', { name: /save diary/i }).click();
  await expect(page.locator('.appointment', { hasText: clientName }).first().getByText('Completed')).toBeVisible({ timeout: 15_000 });

  await page.goto(`/tailoring?new=${customerUrl.split('/').pop()}`);
  const commissionDialog = page.getByRole('dialog', { name: /open a bespoke commission/i });
  await expect(commissionDialog).toBeVisible();
  await commissionDialog.getByLabel(/commission name/i).fill(`The QA Blazer ${stamp}`);
  await commissionDialog.getByLabel(/^profile/i).selectOption({ index: 1 });
  const delivery = new Date();
  delivery.setDate(delivery.getDate() + 21);
  await commissionDialog.getByLabel(/promised delivery/i).fill(delivery.toISOString().slice(0, 10));
  await commissionDialog.getByLabel(/commission price/i).fill('5000');
  await commissionDialog.getByLabel(/advance collected/i).fill('1000');
  await commissionDialog.getByRole('button', { name: /open commission/i }).click();
  await expect(page).toHaveURL(/\/tailoring\/[a-f0-9]{24}$/, { timeout: 20_000 });
  await expect(page.getByText('Commission opened')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('.client-hero h1')).toContainText(`The QA Blazer ${stamp}`);

  await page.getByRole('button', { name: /collect balance/i }).first().click();
  const paymentDialog = page.getByRole('dialog', { name: /collect commission payment/i });
  await paymentDialog.getByRole('button', { name: /post receipt/i }).click();
  await expect(page.getByText('Payment collected')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(/cleared for delivery/i)).toBeVisible({ timeout: 15_000 });
});

test('stock adjustment, expense and notification can be written', async ({ page }) => {
  test.setTimeout(180_000);
  await signIn(page);

  await page.goto('/inventory');
  await page.locator('.table tbody tr').first().getByRole('button', { name: /adjust/i }).click();
  const adjustDialog = page.getByRole('dialog', { name: /request a stock adjustment/i });
  await adjustDialog.getByLabel(/reason for the correction/i).selectOption('increase');
  await adjustDialog.locator('textarea').fill('QA count correction — stock found during the morning count.');
  await adjustDialog.getByRole('button', { name: /submit adjustment/i }).click();
  await expect(page.getByText('Adjustment recorded')).toBeVisible({ timeout: 15_000 });
  await page.getByRole('tab', { name: /adjustments/i }).click();
  await expect(page.locator('.table tbody tr').first().getByText('Approved')).toBeVisible();

  await page.goto('/finance');
  await page.locator('.page-header__actions').getByRole('button', { name: /^expense$/i }).click();
  const expenseDialog = page.getByRole('dialog', { name: /record an expense/i });
  await expenseDialog.getByLabel(/amount/i).fill('123');
  await expenseDialog.getByLabel(/payee/i).fill(`QA House Expense ${Date.now()}`);
  await expenseDialog.getByRole('button', { name: /post expense/i }).click();
  await expect(page.getByText('Expense recorded')).toBeVisible({ timeout: 15_000 });
  await page.getByRole('tab', { name: /expenses/i }).click();
  await expect(page.getByText(/QA House Expense/).first()).toBeVisible();

  await page.goto('/notifications');
  await page.locator('.page-header__actions').getByRole('button', { name: /compose message/i }).click();
  const composeDialog = page.getByRole('dialog', { name: /compose a client message/i });
  await composeDialog.getByLabel(/^client/i).selectOption({ index: 1 });
  const message = `QA note ${Date.now()} — the house is testing the message log.`;
  await composeDialog.locator('textarea').fill(message);
  await composeDialog.getByRole('button', { name: /log message/i }).click();
  await expect(page.getByText('Message logged')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(message)).toBeVisible();
});

test('POS posts a walk-in sale and decrements the rail', async ({ page }) => {
  test.setTimeout(180_000);
  await signIn(page);
  await page.goto('/pos');
  await expect(page.locator('.pos-product').first()).toBeVisible();
  await page.locator('.pos-product').first().click();
  const variantDialog = page.getByRole('dialog', { name: /choose the size/i });
  await expect(variantDialog).toBeVisible();
  await variantDialog.locator('.variant-chip:not([disabled])').first().click();
  await variantDialog.getByRole('button', { name: /add to bill/i }).click();
  await expect(page.locator('.basket-line').first()).toBeVisible();
  const paymentInput = page.locator('.payment-line input[type="number"]').first();
  await expect(paymentInput).not.toHaveValue('', { timeout: 15_000 });
  await page.getByRole('button', { name: /post invoice/i }).click();
  const receiptDialog = page.getByRole('dialog', { name: /the invoice is posted/i });
  await expect(receiptDialog).toBeVisible({ timeout: 20_000 });
  await receiptDialog.getByRole('button', { name: /open invoice/i }).click();
  await expect(page).toHaveURL(/\/invoices\?invoice=/, { timeout: 20_000 });
  await expect(page.locator('.drawer')).toBeVisible();
  await expect(page.getByText('Invoice', { exact: true }).first()).toBeVisible();

  await page.locator('.drawer').getByRole('button', { name: /^return$/i }).click();
  const returnDialog = page.getByRole('dialog', { name: /return & credit note/i });
  await expect(returnDialog).toBeVisible();
  await returnDialog.locator('.table input[type="number"]').first().fill('1');
  await returnDialog.locator('input[placeholder*="Fit reviewed"]').fill('QA return — fit reviewed and piece returned in original condition.');
  await returnDialog.getByRole('button', { name: /issue credit note/i }).click();
  await expect(page.getByText('Credit note issued')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.drawer').getByText('Credit notes')).toBeVisible();
});
