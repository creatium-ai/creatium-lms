import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { noMockApi } from '../../../helpers/mock-api';
import { COURSES } from '../../../mock-api/courses-data';
import { DIVIDED } from '../../../mock-api/modules-data';
import { ModulesPage } from '../../../pages/modules-page';
import { takePicture } from './take-picture';

test.skip(noMockApi, 'signs in through the mock API');

/** The settings of a lesson or a module, and what can be done in them. */
function openedOn(page: Page) {
  const modules = new ModulesPage(page);
  const { dialog } = modules.courses;
  const button = (name: string) => dialog.getByRole('button', { name, exact: true });
  const choose = async (place: number, name: string) => {
    await dialog.getByRole('button', { name: `Lesson or module ${place}:` }).click();
    await page.getByRole('option', { name, exact: true }).click();
  };
  const settingsOf = (lesson: string) =>
    modules.choose(modules.itemMenu(lesson), 'Lesson settings');
  /** In the settings that are open: one lesson or module comes first. */
  const waitFor = async (name: string) => {
    await button('Add a lesson to finish first').click();
    await choose(1, name);
  };
  const save = async () => {
    await button('Save').click();
    await expect(dialog).toBeHidden();
  };
  return { modules, dialog, button, choose, settingsOf, waitFor, save };
}

test('pictures of an author who says what comes first', async ({ page, signInAs }) => {
  const { modules, dialog, button, choose, settingsOf, waitFor, save } = openedOn(page);
  const add = button('Add a lesson to finish first');
  await signInAs('author');
  await modules.open(COURSES.divided);

  await settingsOf(DIVIDED.tour);
  await expect(add).toBeVisible();
  await takePicture(page, 'conditions-1-lesson-without', add);

  await waitFor(DIVIDED.welcome);
  await button('Add another').click();
  await choose(2, DIVIDED.lab);
  await dialog.getByLabel('Score 2, %').fill('80');
  const match = dialog.getByRole('combobox', { name: 'How many of these' });
  await match.click();
  await page.getByRole('option', { name: 'Any of these', exact: true }).click();
  await expect(match).toContainText('Any of these');
  await takePicture(page, 'conditions-2-any-of-two', match);
  await save();

  await modules.choose(modules.moduleMenu(2, DIVIDED.practice), 'Module settings');
  await waitFor(DIVIDED.welcome);
  await takePicture(page, 'conditions-3-module', button('Add another'));
  await save();
  const first = modules.item(DIVIDED.tour).getByText(/^Opens after/);
  await expect(first).toBeVisible();
  await takePicture(page, 'conditions-4-list', first);
});

test('pictures of a condition whose lesson is hidden', async ({ page, signInAs }) => {
  const { modules, settingsOf, waitFor, save } = openedOn(page);
  await signInAs('author');
  await modules.open(COURSES.divided);
  await settingsOf(DIVIDED.lab);
  await waitFor(DIVIDED.tour);
  await save();
  await settingsOf(DIVIDED.tour);
  await waitFor(DIVIDED.welcome);
  await save();
  await modules.choose(modules.itemMenu(DIVIDED.tour), 'Hide');
  const gone = modules.item(DIVIDED.lab).getByText(/No longer waits/);
  await expect(gone).toBeVisible();
  await takePicture(page, 'conditions-5-no-longer-waits', gone);
});

test('pictures of two lessons that would wait for each other', async ({ page, signInAs }) => {
  const mine = openedOn(page);
  await signInAs('author');
  await mine.modules.open(COURSES.divided);

  // The same course in another tab, where the tour waits for the first lesson.
  const tab = await page.context().newPage();
  const theirs = openedOn(tab);
  await theirs.modules.open(COURSES.divided);
  await theirs.settingsOf(DIVIDED.tour);
  await theirs.waitFor(DIVIDED.welcome);
  await theirs.save();
  await theirs.modules.next.click();
  await expect(
    theirs.modules.courses.main.getByRole('link', { name: 'Edit content' }),
  ).toBeVisible();
  await tab.close();

  await mine.settingsOf(DIVIDED.welcome);
  await mine.waitFor(DIVIDED.tour);
  await mine.save();
  // The first save takes in what the other tab saved, and the second one goes in a circle.
  await mine.modules.next.click();
  await expect(page.getByText(/Someone else changed this course/).first()).toBeVisible();
  await mine.modules.next.click();
  const notice = page.getByText(/wait for each other, so nobody could open them/).first();
  await expect(notice).toBeVisible();
  await takePicture(page, 'conditions-6-circle', notice);
});
