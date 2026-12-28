import { test, expect } from '@playwright/test';

async function signIn(page, email) {
  await page.goto('/login');
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill('Automora@2026');
  await page.getByRole('button', { name: /enter the house/i }).click();
  await expect(page.locator('.shell')).toBeVisible({ timeout: 20_000 });
}

function watchErrors(page) {
  const errors = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error' && !/Failed to load resource: the server responded with a status of (401|404)/.test(message.text())) {
      errors.push(`console: ${message.text()}`);
    }
  });
  return errors;
}

test('owner can open detail views and operational dialogs', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = watchErrors(page);
  await signIn(page, 'owner@automora.house');

  await page.goto('/customers');
  await page.locator('.client-card').first().click();
  await expect(page.locator('.client-hero')).toBeVisible();
  await page.getByRole('tab', { name: /measurements/i }).click();
  await expect(page.getByText('Measurements', { exact: true }).first()).toBeVisible();
  const newVersion = page.getByRole('button', { name: /new version/i }).first();
  if (await newVersion.isVisible().catch(() => false)) {
    await newVersion.click();
    await expect(page.getByRole('dialog', { name: /capture a measurement version/i })).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: /cancel/i }).click();
  }
  await page.getByRole('tab', { name: /purchases/i }).click();
  await page.getByRole('tab', { name: /bespoke/i }).click();
  await page.getByRole('tab', { name: /payments/i }).click();
  await page.getByRole('tab', { name: /appointments/i }).click();
  await page.getByRole('button', { name: /^edit$/i }).click();
  await expect(page.getByRole('dialog', { name: /edit client book/i })).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: /cancel/i }).click();

  await page.goto('/products');
  await page.locator('.product-card').first().click();
  await expect(page.locator('.page')).toBeVisible();

  await page.goto('/invoices');
  await expect(page.locator('.table tbody tr').first()).toBeVisible();
  await page.locator('.table tbody tr').first().click();
  await expect(page.locator('.drawer')).toBeVisible();
  await expect(page.getByText('Invoice', { exact: true }).first()).toBeVisible();
  await page.locator('.drawer .icon-button').click();

  await page.goto('/tailoring');
  await page.locator('.grid-2 article.card').first().click();
  await expect(page.locator('.client-hero')).toBeVisible();
  const reschedule = page.getByRole('button', { name: /^reschedule$/i }).first();
  if (await reschedule.isVisible().catch(() => false)) {
    await reschedule.click();
    await expect(page.getByRole('dialog', { name: /reschedule commission/i })).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: /cancel/i }).click();
  }
  const use = page.getByRole('button', { name: /record consumption/i }).first();
  if (await use.isVisible().catch(() => false)) {
    await use.click();
    await expect(page.getByRole('dialog', { name: /record fabric use/i })).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: /cancel/i }).click();
  }

  await page.goto('/production');
  await page.locator('.job-card').first().click();
  await expect(page.locator('.client-hero')).toBeVisible();
  const move = page.getByRole('button', { name: /move stage/i }).first();
  if (await move.isVisible().catch(() => false)) {
    await move.click();
    await expect(page.getByRole('dialog', { name: /move the job card/i })).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: /cancel/i }).click();
  }
  const assign = page.getByRole('button', { name: /assign tailor/i }).first();
  if (await assign.isVisible().catch(() => false)) {
    await assign.click();
    await expect(page.getByRole('dialog', { name: /assign the bench/i })).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: /cancel/i }).click();
  }

  await page.goto('/fabrics');
  await page.locator('.fabric-card').first().click();
  await expect(page.locator('.drawer')).toBeVisible();
  await expect(page.getByText('Rolls', { exact: true })).toBeVisible();
  await page.locator('.drawer').getByRole('button', { name: /receive roll/i }).click();
  await expect(page.getByRole('dialog', { name: /receive a roll/i })).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: /cancel/i }).click();
  await page.locator('.drawer').getByRole('button', { name: /edit fabric/i }).click();
  await expect(page.getByRole('dialog', { name: /edit fabric/i })).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: /cancel/i }).click();
  const rollUse = page.locator('.drawer').getByRole('button', { name: /record use/i }).first();
  if (await rollUse.isVisible().catch(() => false)) {
    await rollUse.click();
    await expect(page.getByRole('dialog', { name: /record cloth use/i })).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: /cancel/i }).click();
  }
  await page.locator('.drawer .icon-button').click();

  await page.goto('/inventory');
  await page.getByRole('tab', { name: /movements/i }).click();
  await expect(page.locator('.page')).toBeVisible();
  await page.getByRole('tab', { name: /adjustments/i }).click();
  await page.getByRole('button', { name: /request adjustment/i }).first().click();
  await expect(page.getByRole('dialog', { name: /request a stock adjustment/i })).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: /cancel/i }).click();
  const approve = page.getByRole('button', { name: /^approve$/i }).first();
  if (await approve.isVisible().catch(() => false)) {
    await approve.click();
    await expect(page.getByRole('dialog', { name: /approve adjustment/i })).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: /cancel/i }).click();
  }

  await page.goto('/procurement');
  await page.locator('.table tbody tr').first().click();
  await expect(page.locator('.drawer')).toBeVisible();
  const receive = page.locator('.drawer').getByRole('button', { name: /receive goods/i });
  if (await receive.isVisible().catch(() => false)) {
    await receive.click();
    await expect(page.getByRole('dialog', { name: /receive goods/i })).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: /cancel/i }).click();
  }
  await page.locator('.drawer .icon-button').click();
  await page.getByRole('tab', { name: /^suppliers$/i }).click();
  await page.locator('.page-header__actions').getByRole('button', { name: /supplier/i }).click();
  await expect(page.getByRole('dialog', { name: /add a supplier/i })).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: /cancel/i }).click();
  await page.locator('.table tbody tr').first().getByRole('button', { name: /edit/i }).click();
  await expect(page.getByRole('dialog', { name: /edit supplier/i })).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: /cancel/i }).click();

  await page.goto('/finance');
  await page.getByRole('tab', { name: /receipts/i }).click();
  await expect(page.locator('.table tbody tr').first()).toBeVisible();
  await page.getByRole('tab', { name: /expenses/i }).click();
  await expect(page.locator('.table tbody tr').first()).toBeVisible();
  await page.locator('.page-header__actions').getByRole('button', { name: /expense/i }).click();
  await expect(page.getByRole('dialog', { name: /record an expense/i })).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: /cancel/i }).click();
  await page.getByRole('tab', { name: /payables/i }).click();
  const pay = page.getByRole('button', { name: /pay supplier/i }).first();
  if (await pay.isVisible().catch(() => false)) {
    await pay.click();
    await expect(page.getByRole('dialog', { name: /pay supplier/i })).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: /cancel/i }).click();
  }
  await page.getByRole('tab', { name: /daily close/i }).click();
  await page.locator('.page-header__actions').getByRole('button', { name: /close day/i }).click();
  await expect(page.getByRole('dialog', { name: /close the day/i })).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: /cancel/i }).click();

  await page.goto('/reports');
  await expect(page.locator('.recharts-responsive-container').first()).toBeVisible();
  await page.getByRole('button', { name: /7 days/i }).click();
  await expect(page.locator('.page')).toBeVisible();

  await page.goto('/notifications');
  await page.locator('.page-header__actions').getByRole('button', { name: /compose message/i }).click();
  await expect(page.getByRole('dialog', { name: /compose a client message/i })).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: /cancel/i }).click();
  await page.locator('.notification-row').first().click();
  await expect(page.locator('.drawer')).toBeVisible();
  await expect(page.getByText('Delivery record')).toBeVisible();
  await page.locator('.drawer .icon-button').click();

  await page.goto('/users');
  await page.getByRole('tab', { name: /roles & permissions/i }).click();
  await page.locator('.role-card').first().getByRole('button', { name: /edit/i }).click();
  await expect(page.getByRole('dialog', { name: /edit /i })).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: /cancel/i }).click();
  await page.getByRole('tab', { name: /^staff$/i }).click();
  await page.locator('.table tbody tr').first().getByRole('button', { name: /^edit$/i }).click();
  await expect(page.getByRole('dialog', { name: /edit staff account/i })).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: /cancel/i }).click();
  await page.locator('.table tbody tr').first().getByRole('button', { name: /password/i }).click();
  await expect(page.getByRole('dialog', { name: /reset password/i })).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: /cancel/i }).click();
  await page.locator('.page-header__actions').getByRole('button', { name: /add staff/i }).click();
  await expect(page.getByRole('dialog', { name: /add a staff account/i })).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: /cancel/i }).click();

  await page.goto('/audit');
  await page.getByRole('button', { name: /inspect payload/i }).first().click();
  await expect(page.locator('.audit-detail')).toBeVisible();
  await page.getByRole('button', { name: /hide payload/i }).click();

  await page.goto('/settings');
  const settingsSections = [
    ['Billing & tax', 'Billing & tax'],
    ['Discount limits', 'Discount guardrails'],
    ['Bank & payments', 'Bank & payments'],
    ['Notifications', 'Notification providers'],
    ['House identity', 'House identity'],
  ];
  for (const [nav, heading] of settingsSections) {
    await page.locator('.settings-nav').getByRole('button', { name: nav }).click();
    await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
  }

  expect(errors, errors.join('\n')).toEqual([]);
});

test('tailor is scoped to the floor and mobile layout stays intact', async ({ browser }) => {
  test.setTimeout(120_000);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  const errors = watchErrors(page);
  await signIn(page, 'tailor@automora.house');
  await expect(page).toHaveURL(/\/production/);
  await expect(page.locator('.job-card').first()).toBeVisible();
  await expect(page.locator('.nav').getByText('Ledger')).toHaveCount(0);
  await page.goto('/finance');
  await expect(page).toHaveURL(/\/production/);
  await page.locator('.menu-toggle').click();
  await expect(page.locator('.sidebar.is-open')).toBeVisible();
  await page.locator('.nav__link', { hasText: 'Measurements' }).click();
  await expect(page.locator('.page')).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(2);
  expect(errors, errors.join('\n')).toEqual([]);
  await context.close();
});
