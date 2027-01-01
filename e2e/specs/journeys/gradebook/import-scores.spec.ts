import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { COURSES, CROWD } from '../../../mock-api/courses-data';
import { seedPeople } from '../../../mock-api/people-data';
import { CoursesPage, REPORT_PATH } from '../../../pages/courses-page';

test.skip(noMockApi, 'signs in through the mock API');

test('an admin checks a file of scores, saves it, and finds them in the gradebook', async ({
  page,
  signInAs,
}) => {
  const courses = new CoursesPage(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await signInAs('admin');
  const gradebook = `${REPORT_PATH}/${COURSES.crowded}/gradebook`;
  await courses.open(gradebook);
  await courses.main.getByRole('button', { name: 'Import scores' }).click();
  await page.waitForURL(`**${gradebook}/import`);
  await expectSound(page);

  // The mock gives the first person of the course both scores.
  const email = seedPeople().slice(-CROWD)[0]?.email;
  const file = [
    'email,lesson,score,reason',
    `${email},Safety quiz,77,Taken on paper`,
    'nobody@example.org,Safety quiz,80,Taken on paper',
  ].join('\r\n');
  const input = courses.main.locator('input[type="file"]');
  await expect(async () => {
    const buffer = Buffer.from(file);
    await input.setInputFiles({ name: 'scores.csv', mimeType: 'text/csv', buffer });
    await expect(courses.main.getByRole('heading', { name: 'Check scores.csv' })).toBeVisible({
      timeout: 1_000,
    });
  }).toPass();
  await expect(courses.main.getByText('77%, now 90%')).toBeVisible();
  await expect(
    courses.main.getByText('Nobody with this email is in this gradebook.'),
  ).toBeVisible();
  await expectSound(page);

  await courses.main.getByRole('button', { name: 'Save 1 score, leave out 1 line' }).click();
  await expect(courses.main.getByRole('heading', { name: '1 score saved' })).toBeVisible();
  await expectSound(page);
  await courses.main.getByRole('button', { name: 'See the gradebook' }).click();
  await page.waitForURL(`**${gradebook}`);
  await expect(courses.main.getByRole('table').getByText('77%').first()).toBeVisible();
});
