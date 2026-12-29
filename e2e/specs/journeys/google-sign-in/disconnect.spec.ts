import type { Request } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';
import { GOOGLE_URL } from '../../../helpers/ports';

test.skip(noMockApi, 'signs in through the mock API');
test.use({ baseURL: GOOGLE_URL });

for (const [who, address] of [
  ['learner', '/settings'],
  ['unit-manager', '/admin/settings/account'],
] as const) {
  test(`a ${who} sees the Google account that opens theirs, and disconnects it`, async ({
    page,
    signInAs,
  }) => {
    // Next navigates within one document. Its original networkidle event can
    // already have fired, and a cached return may make no connector request.
    const pending = new Set<Request>();
    let lastActivity = Date.now();
    page.on('request', (request) => {
      pending.add(request);
    });
    const finished = (request: Request) => {
      pending.delete(request);
      lastActivity = Date.now();
    };
    page.on('requestfinished', finished);
    page.on('requestfailed', finished);
    const waitForReads = async () => {
      lastActivity = Date.now();
      await expect.poll(() => pending.size === 0 && Date.now() - lastActivity >= 500).toBe(true);
    };
    await signInAs(who);
    await page.goto(address);
    const disconnect = page.getByRole('button', { name: 'Disconnect Google' });
    await expect(disconnect).toBeVisible();
    if (who === 'unit-manager') {
      await page.setViewportSize({ width: 320, height: 640 });
      const state = page.getByText('Connected', { exact: true });
      const bottom = await state.evaluate((node) => node.getBoundingClientRect().bottom);
      const top = await disconnect.evaluate((node) => node.getBoundingClientRect().top);
      expect(top).toBeGreaterThanOrEqual(bottom);
    }
    await disconnect.click();
    await page.getByRole('button', { name: 'Disconnect', exact: true }).click();
    await expect(page.getByText('Not connected')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Disconnect Google' })).toHaveCount(0);
    await expect(page.getByText('Not connected')).toBeFocused();
    await page.setViewportSize({ width: 1440, height: 900 });
    const away = who === 'learner' ? '/courses' : '/admin/people';
    await page
      .locator('a[href="' + away + '"]:visible')
      .first()
      .click();
    await expect(page).toHaveURL((url) => url.pathname === away);
    // The URL changes before the destination has loaded its scripts.
    const name = who === 'learner' ? 'My courses' : 'People';
    const destination = page.getByRole('heading', { level: 1, name, exact: true });
    await expect(destination).toBeVisible();
    await waitForReads();
    await page.goBack();
    await expect(destination).toBeHidden();
    await expect(page).toHaveURL((url) => url.pathname === address);
    await expect(page.getByRole('main')).toBeVisible();
    await expect(disconnect).toHaveCount(0);
    // Back may reload scripts or refresh connections. Don't abort those reads on reload.
    await waitForReads();
    await page.reload();
    await expect(page.getByRole('main')).toBeVisible();
    await expect(page.getByText('Google', { exact: true })).toHaveCount(0);
  });
}
