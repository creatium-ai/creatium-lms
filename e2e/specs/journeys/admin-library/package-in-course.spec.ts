import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { atEverySize } from '../../../helpers/every-size';
import { controlLibrary } from '../../../helpers/library-api';
import { noMockApi } from '../../../helpers/mock-api';
import { controlPackages } from '../../../helpers/packages-api';
import { expectSound } from '../../../helpers/sound';
import { COURSES } from '../../../mock-api/courses-data';
import { ModulesPage } from '../../../pages/modules-page';

const FROM_LIBRARY = 'Choose from the library';
const ATTACH = 'Attach package';
const LONG = 240_000;

test.skip(noMockApi, 'signs in through the mock API');

test.beforeEach(async ({ request, signInAs }) => {
  const token = await signInAs('author');
  await controlPackages(request, token, { op: 'library', on: true });
  await controlLibrary(request, token, { op: 'packages' });
});

async function pick(page: Page, title: string): Promise<void> {
  await page.getByRole('button', { name: /^Package Choose/ }).click();
  const option = page.getByRole('option', { name: `· ${title} ·` });
  await expect(option).toHaveAccessibleName(/^#[0-9A-F]{8} · .+ · .+ UTC$/);
  const label = await option.innerText();
  await option.click();
  await expect(page.getByRole('button', { name: `Package ${label}`, exact: true })).toBeVisible();
}

test('an author puts a package of the library in a new course', async ({ page }) => {
  const modules = new ModulesPage(page);
  const { courses } = modules;
  await courses.startCourse('Working safely at height');
  await modules.startPackage('Module 1');
  await courses.dialogButton(FROM_LIBRARY).click();
  await expect(courses.dialogButton(ATTACH)).toBeDisabled();
  await expectSound(page);

  await pick(page, 'Fixture SCORM');
  await courses.dialogButton(ATTACH).click();
  await expect(courses.dialog.getByText('Fixture SCORM added to Module 1.')).toBeVisible();
  await expect(courses.dialogButton('Choose a file')).toBeVisible();
  await courses.dialogButton('Done').click();
  await modules.expectOutline([['', 'Fixture SCORM']]);

  await page.reload();
  await modules.expectOutline([['', 'Fixture SCORM']]);
});

test('a package of the other kind goes in a course that is there', async ({ page }) => {
  const modules = new ModulesPage(page);
  const { courses } = modules;
  await modules.open(COURSES.empty);
  await courses.askForItem();
  await courses.tile('SCORM, cmi5 or H5P').click();
  await courses.dialogButton(FROM_LIBRARY).click();
  await courses.dialog.getByRole('combobox', { name: 'Package type' }).click();
  await page.getByRole('option', { name: 'cmi5', exact: true }).click();
  await pick(page, 'Fixture cmi5');
  await courses.dialogButton(ATTACH).click();
  await courses.dialogButton('Done').click();
  await expect(modules.item('Fixture cmi5')).toBeVisible();
});

test('the choice fits every screen', async ({ page }) => {
  test.setTimeout(LONG);
  const modules = new ModulesPage(page);
  const { courses } = modules;
  await courses.startCourse('Working safely at height');
  await modules.startPackage('Module 1');
  await atEverySize(page, () => courses.dialogButton(FROM_LIBRARY).scrollIntoViewIfNeeded());
  await courses.dialogButton(FROM_LIBRARY).click();
  await atEverySize(page, () => courses.dialogButton(ATTACH).scrollIntoViewIfNeeded());
});
