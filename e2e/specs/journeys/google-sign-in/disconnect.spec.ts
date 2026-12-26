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
    await signInAs(who);
    await page.goto(address);
    await page.getByRole('button', { name: 'Disconnect Google' }).click();
    await page.getByRole('button', { name: 'Disconnect', exact: true }).click();
    await expect(page.getByText('Not connected')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Disconnect Google' })).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole('main')).toBeVisible();
    await expect(page.getByText('Google', { exact: true })).toHaveCount(0);
  });
}
