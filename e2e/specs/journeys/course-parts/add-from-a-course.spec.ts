import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { CLASS, COURSES } from '../../../mock-api/courses-data';
import { DIVIDED as D } from '../../../mock-api/modules-data';
import { ModulesPage } from '../../../pages/modules-page';

const MODULE = 'Getting started';
const LESSON = 'What to remember';
const FILM = 'Watch how it is done';

test.skip(noMockApi, 'signs in through the mock API');

test('an author takes a module and a lesson from another course', async ({ page, signInAs }) => {
  const modules = new ModulesPage(page);
  const { courses } = modules;
  const { dialog } = courses;
  const choose = async () => {
    await courses.startItem(D.practice, 'From another course');
    await dialog.getByRole('button', { name: /^Course/ }).click();
    await page.getByRole('combobox', { name: 'Search courses' }).fill(CLASS.title);
    // The list first opens unfiltered and still moves, so a click then can miss.
    await expect(page.getByRole('option').first()).toContainText(CLASS.title);
    await page.getByRole('option', { name: new RegExp(`^${CLASS.title}`) }).click();
    await expect(dialog.getByRole('checkbox', { name: MODULE })).toBeVisible();
  };
  await signInAs('author');
  await modules.open(COURSES.divided);

  await choose();
  await dialog.getByRole('checkbox', { name: LESSON }).check();
  await expect(dialog.getByText(`In ${D.practice}`, { exact: true })).toBeVisible();
  await expectSound(page);
  await courses.dialogButton('Add lesson').click();
  await expect(dialog).toBeHidden();
  await modules.expectOutline([
    [D.basics, D.welcome, D.tour],
    [D.practice, D.lab, LESSON],
  ]);

  await choose();
  await dialog.getByRole('checkbox', { name: MODULE }).check();
  await expect(dialog.getByRole('checkbox', { name: FILM })).toBeChecked();
  await expect(dialog.getByRole('checkbox', { name: FILM })).toBeDisabled();
  await courses.dialogButton('Add 2 lessons').click();
  await expect(dialog).toBeHidden();
  const outline = [
    [D.basics, D.welcome, D.tour],
    [D.practice, D.lab, LESSON],
    [MODULE, FILM, LESSON],
  ] as const;
  await modules.expectOutline(outline);

  // It is stored, and the other course has what it had.
  await page.reload();
  await modules.expectOutline(outline);
  await modules.open(CLASS.id);
  await modules.expectOutline([[MODULE, FILM, LESSON]]);
});
