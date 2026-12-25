import { expect, test } from '../../../fixtures/learner';
import { noMockApi } from '../../../helpers/mock-api';

test.skip(noMockApi, 'the company is one of the mock API');

for (const typed of ['/North-School', '/NORTH-SCHOOL?from=mail']) {
  test(`${typed} opens the sign-in page of the company`, async ({ page }) => {
    const answer = await page.goto(typed);
    expect(answer?.status()).toBe(200);
    await expect(page).toHaveURL(new RegExp(`${typed.toLowerCase().replace('?', '\\?')}$`));
    await expect(page.getByText('North School').first()).toBeVisible();
  });
}

test('an address no company has is a missing page after one step', async ({ pageExpecting }) => {
  // The browser itself notes a missing page as an error.
  const page = await pageExpecting([/^HTTP 404: \S+\/no-such-school$/, /status of 404/]);
  const answer = await page.goto('/No-Such-School');
  expect(answer?.status()).toBe(404);
  await expect(page).toHaveURL(/\/no-such-school$/);
  await expect(page.getByRole('heading', { name: 'This page does not exist' })).toBeVisible();
});
