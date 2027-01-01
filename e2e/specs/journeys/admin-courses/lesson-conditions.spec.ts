// An author says what comes before a lesson, and sees it in the list. Two that wait for each other
// cannot be chosen.
import { expect, test } from '../../../fixtures/learner';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { COURSES } from '../../../mock-api/courses-data';
import { DIVIDED } from '../../../mock-api/modules-data';
import { ModulesPage } from '../../../pages/modules-page';

test.skip(noMockApi, 'signs in through the mock API');

test('an author gives a lesson what comes first', async ({ page, signInAs }) => {
  const modules = new ModulesPage(page);
  const { dialog } = modules.courses;
  const button = (name: string) => dialog.getByRole('button', { name, exact: true });
  const which = (place: number) =>
    dialog.getByRole('button', { name: `Lesson or module ${place}:` });
  const option = (name: string) => page.getByRole('option', { name, exact: true });
  await signInAs('author');
  await modules.open(COURSES.divided);

  await test.step('a lesson opens after another one, or after a score', async () => {
    await modules.choose(modules.itemMenu(DIVIDED.tour), 'Lesson settings');
    await button('Add a lesson to finish first').click();
    await button('Save').click();
    await expect(dialog.getByText('Choose a lesson or a module.')).toBeVisible();
    await which(1).click();
    await option(DIVIDED.welcome).click();
    await button('Add another').click();
    await which(2).click();
    await option(DIVIDED.lab).click();
    await dialog.getByLabel('Score 2, %').fill('80');
    await dialog.getByRole('combobox', { name: 'How many of these' }).click();
    await option('Any of these').click();
    await expectSound(page);
    await button('Save').click();
    await expect(
      modules
        .item(DIVIDED.tour)
        .getByText(`Opens after ${DIVIDED.welcome} or 80% in ${DIVIDED.lab}`),
    ).toBeVisible();
  });

  await test.step('the lesson it waits for cannot wait for it', async () => {
    await modules.choose(modules.itemMenu(DIVIDED.welcome), 'Lesson settings');
    await button('Add a lesson to finish first').click();
    await which(1).click();
    await expect(option(DIVIDED.lab)).toBeVisible();
    await expect(option(DIVIDED.tour)).toHaveCount(0);
    await page.keyboard.press('Escape');
    await button('Remove condition 1').click();
    await button('Save').click();
  });

  await test.step('it is still there once it is saved', async () => {
    await modules.next.click();
    await expect(modules.courses.main.getByRole('link', { name: 'Edit content' })).toBeVisible();
    await modules.open(COURSES.divided);
    await expect(modules.item(DIVIDED.tour).getByText(/^Opens after/)).toBeVisible();
  });
});
