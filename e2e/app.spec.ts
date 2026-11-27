import { expect, test } from '@playwright/test';

test('verifies three-screen flow, empty state, and error state without console errors', async ({ page }) => {
  const consoleErrors: string[] = [];
  page.on('pageerror', (err) => consoleErrors.push(err.message));

  await page.setViewportSize({ width: 393, height: 852 });
  await page.goto('/alarms');

  // Screen 1: Alarms
  await expect(page.getByTestId('alarm-row-07:10')).toBeVisible();
  await expect(page.getByTestId('alarm-row-15:30')).toBeVisible();
  await expect(page.getByTestId('alarm-row-18:25')).toBeVisible();
  await expect(page.getByTestId('alarms-region-label')).toContainText('Житомирський р-н');

  // Non-happy state 1: Empty state on Frost-only filter
  await page.getByTestId('condition-alert').click();
  await page.getByTestId('condition-rain').click();
  await page.getByTestId('condition-frost').click();
  await expect(page.getByTestId('alarms-empty-state')).toBeVisible();
  await page.getByTestId('reset-filter-btn').click();
  await expect(page.getByTestId('alarm-row-07:10')).toBeVisible();

  // Transition 1 -> 2 via '+' FAB to AI Bot
  await page.getByTestId('add-alarm-fab').click();
  await expect(page.getByTestId('ai-bot-page')).toBeVisible();

  // Non-happy state 2: Empty prompt error state
  await page.getByTestId('bot-send-btn').click();
  await expect(page.getByTestId('bot-error-banner')).toBeVisible();

  // Happy path on AI Bot: create 08:00 alarm and navigate back
  await page.getByTestId('bot-input').fill('Постав будильник на 08:00 при тривозі');
  await page.getByTestId('bot-send-btn').click();
  await expect(page.getByTestId('smart-chip-08:00')).toBeVisible();
  await page.getByTestId('smart-chip-08:00').click();
  await expect(page.getByTestId('alarm-row-08:00')).toBeVisible();

  // Transition -> Screen 3: Settings Bento Grid (3x3 -> 2x2 + shared location)
  await page.locator('ion-tab-button[tab="settings"]').click();
  await expect(page.getByTestId('settings-page')).toBeVisible();
  await page.getByTestId('grid-2x2-btn').click();
  await expect(page.getByTestId('settings-bento-grid')).toHaveClass(/aa-bento-grid--2x2/);
  await page.getByTestId('tile-location').click();
  await expect(page.getByTestId('settings-location-chip')).toContainText('Київський р-н');

  // Verify shared region change reflected back on Screen 1
  await page.locator('ion-tab-button[tab="alarms"]').click();
  await expect(page.getByTestId('alarms-region-label')).toContainText('Київський р-н');

  expect(consoleErrors).toEqual([]);
});
