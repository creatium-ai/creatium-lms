import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';
import { COURSES } from '../../../mock-api/courses-data';
import { COURSES_PATH } from '../../../pages/courses-page';

test.skip(noMockApi, 'signs in through the mock API');

test('"Next: review" cannot be pressed before the page runs', async ({ page, signInAs }) => {
  const scripts = Promise.withResolvers<undefined>();
  await page.route('**/_next/static/**/*.js', async (route) => {
    await scripts.promise;
    await route.continue();
  });
  await signInAs('author');
  await page.goto(`${COURSES_PATH}/${COURSES.divided}/content`, { waitUntil: 'commit' });
  const next = page.getByRole('button', { name: 'Next: review' });
  await expect(next).toBeDisabled();

  scripts.resolve(undefined);
  await expect(next).toBeEnabled();
});
