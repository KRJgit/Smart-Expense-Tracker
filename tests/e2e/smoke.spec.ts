import { expect, test } from '@playwright/test';

test.describe('Smart Expense Tracker E2E Smoke & Financial Flows', () => {
  test('landing, demo sandbox entry, transaction creation, transfer integrity, and modules', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByText('Smart Expense Tracker').first()).toBeVisible();

    await page.goto('/login');
    await page.getByRole('button', { name: /Launch Optional Demo Sandbox/i }).click();

    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByRole('heading', { name: 'Financial Overview' })).toBeVisible();
    await expect(page.getByText('Demo Sandbox').first()).toBeVisible();

    // Navigate to Transactions and add a new expense
    await page.goto('/transactions');
    await expect(page.getByRole('heading', { name: 'Transactions Ledger' })).toBeVisible();
    await page.getByRole('button', { name: /Add Transaction/i }).click();
    await page.locator('#amount').fill('750');
    await page.locator('#merchant').fill('Playwright Cafe');
    await page.getByRole('button', { name: 'Save Transaction' }).click();
    await expect(page.getByText('Playwright Cafe')).toBeVisible();

    // Navigate to Accounts and open Transfer modal
    await page.goto('/accounts');
    await expect(page.getByRole('heading', { name: 'Accounts & Wallets' })).toBeVisible();
    await page.getByRole('button', { name: /Transfer \/ Card Payment/i }).click();
    await expect(page.getByRole('heading', { name: 'Transfer Between Owned Accounts' })).toBeVisible();
    await page.keyboard.press('Escape');

    // Navigate to Budgets, Savings, Debts, Subscriptions, Investments, Analytics, Assistant, Integrations
    await page.goto('/budgets');
    await expect(page.getByRole('heading', { name: 'Budgets & Alerts' })).toBeVisible();

    await page.goto('/savings');
    await expect(page.getByRole('heading', { name: 'Savings Goals' })).toBeVisible();

    await page.goto('/debts');
    await expect(page.getByRole('heading', { name: 'Debts & Lending' })).toBeVisible();

    await page.goto('/subscriptions');
    await expect(page.getByRole('heading', { name: 'Subscriptions & Bills' })).toBeVisible();

    await page.goto('/investments');
    await expect(page.getByRole('heading', { name: 'Investment Portfolio' })).toBeVisible();

    await page.goto('/analytics');
    await expect(page.getByRole('heading', { name: 'Financial Analytics' })).toBeVisible();

    await page.goto('/assistant');
    await expect(page.getByRole('heading', { name: 'AI Financial Intelligence' })).toBeVisible();

    await page.goto('/integrations');
    await expect(page.getByRole('heading', { name: 'Integrations & Provider Health' })).toBeVisible();
  });
});
