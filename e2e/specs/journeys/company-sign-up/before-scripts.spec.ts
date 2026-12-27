import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';

test.skip(noMockApi, 'uses the sign-up of the mock API');

// Its address is free. A taken one would be refused: Continue is pressed before another is offered.
const COMPANY = 'Stone Quay';

test('sign-up keeps what is typed before the page runs, and cannot be sent until then', async ({
  page,
}) => {
  let release = (): void => undefined;
  const scripts = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/_next/static/**/*.js', async (route) => {
    await scripts;
    await route.continue();
  });
  await page.goto('/sign-up', { waitUntil: 'commit' });
  const next = page.getByRole('button', { name: 'Continue' });
  await expect(next).toBeDisabled();
  await page.getByLabel('Company name').fill(COMPANY);
  await page.getByLabel('Work email').fill('lea@example.org');

  release();
  await expect(next).toBeEnabled();
  await expect(page.getByLabel('Company name')).toHaveValue(COMPANY);
  await next.click();
  await expect(page.getByRole('heading', { level: 1, name: 'Check your email' })).toBeFocused();
});
