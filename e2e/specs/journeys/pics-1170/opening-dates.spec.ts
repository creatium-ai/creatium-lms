import { expect, test } from '../../../fixtures/learner';
import { pickTheme } from '../../../helpers/learner-theme';
import { change } from '../../../helpers/learning';
import { noMockApi } from '../../../helpers/mock-api';
import { COURSES } from '../../../mock-api/courses-data';
import { itemId, MODULE_COURSES } from '../../../mock-api/module-courses';
import { DIVIDED } from '../../../mock-api/modules-data';
import { ModulesPage } from '../../../pages/modules-page';
import { LOOKS } from './prepare';
import { takePicture } from './take-picture';

const DAY_MS = 86_400_000;
const LESSONS = [1, 2, 3, 4, 5, 6];
const COURSE = MODULE_COURSES.onboarding;
/** So many days from now: a date in a picture is then one that could be. */
const inDays = (days: number): string => new Date(Date.now() + days * DAY_MS).toISOString();

test.skip(noMockApi, 'signs in through the mock API');
test.use({ timezoneId: 'America/New_York' });

test('pictures of giving lessons a day to open', async ({ page, signInAs }) => {
  const modules = new ModulesPage(page);
  const { dialog } = modules.courses;
  const pick = async (way: string) => {
    await dialog.getByRole('combobox', { name: 'Opens' }).click();
    await page.getByRole('option', { name: way, exact: true }).click();
  };
  await signInAs('author');
  await modules.open(COURSES.divided);
  await modules.choose(modules.itemMenu(DIVIDED.tour), 'Change');
  await pick('On a day');
  const day = dialog.getByLabel('Day and time');
  await day.fill(`${inDays(14).slice(0, 'YYYY-MM-DD'.length)}T09:00`);
  await takePicture(page, 'opening-1-choose-a-day', day);
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(modules.item(DIVIDED.tour).getByText(/Opens \d/)).toBeVisible();

  await modules.choose(modules.moduleMenu(1, DIVIDED.basics), 'Module settings');
  await pick('Some days after the start');
  await dialog.getByLabel('Days after the start').fill('3');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(modules.moduleRow(1).getByText('Opens 3 days after the start')).toBeVisible();
  await expect(dialog).toHaveCount(0);
  await takePicture(page, 'opening-2-in-the-lesson-list', modules.moduleRow(1));
});

for (const { look, theme } of LOOKS) {
  test(`pictures of closed lessons in ${look}`, async ({ page, request, signInAs }) => {
    await pickTheme(request, await signInAs('it-admin'), theme);
    const token = await signInAs('modules-learner');
    for (const place of LESSONS) {
      const opensAt = inDays(5 + place);
      const lesson = { courseId: COURSE, itemId: itemId('onboarding', place), opensAt };
      await change(request, token, { action: 'opens-at', ...lesson });
    }
    const main = page.getByRole('main');
    await page.goto(`/courses/${COURSE}`);
    const next = main.getByText(/Next lesson opens \w/).filter({ visible: true });
    await expect(next.first()).toBeVisible();
    await takePicture(page, `opening-3-course-page-${look}`);

    await page.goto(`/courses/${COURSE}/items/${itemId('onboarding', 3)}`);
    const closed = main.getByText(/Opens \w{3} \d/).filter({ visible: true });
    await expect(closed.first()).toBeVisible();
    await takePicture(page, `opening-4-closed-lesson-${look}`);
  });
}
