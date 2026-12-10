import { expect, test } from '@playwright/test';

test('AlarmAlert: clickable clock dial (07:43 instant +), Google Maps tab sync, hosted alerts & rozklad', async ({
  context,
  page,
}) => {
  await page.goto('/alarms');
  await expect(page.getByTestId('alarms-page')).toBeVisible();
  await expect(page.getByTestId('alarms-region-label')).toContainText('Житомирська обл. · Житомирський р-н');

  // Click hour 7 and minute 43 on the dial, toggle frost icon, press + -> instant alarm added
  await page.getByTestId('dial-hour-7').click({ force: true });
  await page.getByTestId('dial-minute-43').click({ force: true });
  await expect(page.getByTestId('dial-selected-time')).toHaveText('07:43');

  await page.getByTestId('condition-frost').click();
  await page.getByTestId('add-alarm-fab').click();
  await expect(page.getByTestId('alarm-row-07:43')).toBeVisible();
  await expect(page.getByTestId('alarm-row-07:43').locator('[data-condition="frost"]')).toBeVisible();

  // Alerts tab hosts https://alerts.in.ua/
  await page.locator('ion-tab-button[tab="alerts"]').click();
  await expect(page.getByTestId('alerts-iframe')).toHaveAttribute('src', 'https://alerts.in.ua/');

  // Schedule tab hosts rozklad.ztu.edu.ua/schedule/group/list via /schedule/group/list
  await page.locator('ion-tab-button[tab="schedule"]').click();
  await expect(page.getByTestId('schedule-iframe')).toHaveAttribute('src', '/schedule/group/list');

  // Settings tab shows Oblast & Raion and opens Google Maps picker in a new tab
  await page.locator('ion-tab-button[tab="settings"]').click();
  await expect(page.getByTestId('tile-location')).toContainText('Житомирська обл. · Житомирський р-н');

  const [mapTab] = await Promise.all([context.waitForEvent('page'), page.getByTestId('tile-location').click()]);
  await mapTab.waitForLoadState('domcontentloaded');
  await expect(mapTab.getByTestId('map-picker-page')).toBeVisible();
});
