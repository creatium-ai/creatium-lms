// An author says when a lesson and a module open, and sees the dates in the list and the preview.
import { expect, test } from '../../../fixtures/learner';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { COURSES } from '../../../mock-api/courses-data';
import { DIVIDED } from '../../../mock-api/modules-data';
import { LearnerModulesPage } from '../../../pages/learner-modules-page';
import { ModulesPage } from '../../../pages/modules-page';

const ID = COURSES.divided;

test.skip(noMockApi, 'signs in through the mock API');
test.use({ timezoneId: 'America/New_York' });

test('an author gives a lesson and a module the day they open', async ({ page, signInAs }) => {
  const modules = new ModulesPage(page);
  const learner = new LearnerModulesPage(page);
  const row = modules.item(DIVIDED.tour);
  const { dialog } = modules.courses;
  const pick = async (way: string) => {
    await dialog.getByRole('combobox', { name: 'Opens' }).click();
    await page.getByRole('option', { name: way, exact: true }).click();
  };
  await signInAs('author');
  await modules.open(ID);

  await test.step('a lesson opens on a day', async () => {
    await modules.choose(modules.itemMenu(DIVIDED.tour), 'Change');
    await pick('On a day');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog.getByText('Choose a day and a time.')).toBeVisible();
    await dialog.getByLabel('Day and time').fill('2095-01-05T09:00');
    await expectSound(page);
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(row.getByText('\u00b7 Opens 5 Jan 2095')).toBeVisible();
  });

  await test.step('a module opens some days after the start', async () => {
    await modules.choose(modules.moduleMenu(1, DIVIDED.basics), 'Module settings');
    await pick('Some days after the start');
    await dialog.getByLabel('Days after the start').fill('731');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog.getByText('Use a whole number from 0 to 730.')).toBeVisible();
    await dialog.getByLabel('Days after the start').fill('3');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(modules.moduleRow(1).getByText('Opens 3 days after the start')).toBeVisible();
    await expectSound(page);
  });

  await test.step('the preview says the day, and opens the lesson all the same', async () => {
    await modules.next.click();
    await expect(modules.courses.main.getByRole('link', { name: 'Edit content' })).toBeVisible();
    await page.goto(`/courses/${ID}/preview`);
    const basics = learner.button(new RegExp(DIVIDED.basics));
    await basics.waitFor();
    // It starts closed, and a press before the page is ready does nothing.
    await expect(async () => {
      if ((await basics.getAttribute('aria-expanded')) === 'false') {
        await basics.click();
      }
      const day = learner.main.getByText('Opens Jan 5, 2095').filter({ visible: true });
      await expect(day.first()).toBeVisible({ timeout: 1_000 });
    }).toPass();
    await expect(
      learner.main.getByRole('link', { name: new RegExp(DIVIDED.tour) }).first(),
    ).toBeVisible();
  });
});
