import { expect, test } from '../../../fixtures/learner';
import { noMockApi } from '../../../helpers/mock-api';

test.skip(noMockApi, 'signs in through the mock API');

test('a one-line website error leaves the heading and fields above it in place', async ({
  pageExpecting,
  signInAs,
}) => {
  await signInAs('new-admin');
  const page = await pageExpecting([/HTTP 400: .*website-/, /console error: .*400/]);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/admin/setup');
  await page.route('**/admin-api/website-*', (route) => route.fulfill({ status: 400, json: {} }));
  const address = page.getByRole('textbox', { name: 'Company website' });
  await address.fill('invalid');
  await page.evaluate(() => document.fonts.ready);
  const heading = page.getByRole('heading', { level: 1 });
  const before = await heading.boundingBox();
  const field = await address.boundingBox();
  await address.press('Enter');
  await expect(page.getByText('Check the website address and try again.')).toBeVisible();
  expect(await heading.boundingBox()).toEqual(before);
  expect(await address.boundingBox()).toEqual(field);
});
