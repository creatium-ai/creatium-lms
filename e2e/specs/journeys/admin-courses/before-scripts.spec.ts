import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';
import { COURSES } from '../../../mock-api/courses-data';
import { COURSES_PATH } from '../../../pages/courses-page';

test.skip(noMockApi, 'signs in through the mock API');

test('"Next: review" cannot be pressed before the page runs', async ({ page, signInAs }) => {
  let release = (): void => undefined;
  const scripts = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/_next/static/**/*.js', async (route) => {
    await scripts;
    await route.continue();
  });
  await signInAs('author');
  await page.goto(`${COURSES_PATH}/${COURSES.divided}/content`, { waitUntil: 'commit' });
  const next = page.getByRole('button', { name: 'Next: review' });
  await expect(next).toBeDisabled();

  release();
  await expect(next).toBeEnabled();
});
