import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';
import { EDGE_SIZES, SIZES } from '../../../helpers/sizes';
import { expectSound } from '../../../helpers/sound';
import { expectTouchTarget } from '../../../helpers/targets';
import { COURSES } from '../../../mock-api/courses-data';
import { DIVIDED as D } from '../../../mock-api/modules-data';
import type { LessonKind } from '../../../pages/courses-page';
import { ModulesPage } from '../../../pages/modules-page';

const CALL = 'https://coach.example.org/first-call';
const CODE = `<iframe src="${CALL}" allow="microphone"></iframe>`;
const KINDS: readonly LessonKind[] = [
  ...(['Page', 'Video', 'File', 'Web page', 'SCORM, cmi5 or H5P'] as const),
  ...(['Coach', 'Roleplay', 'Assessment', 'Simulation', 'Classroom session'] as const),
  ...(['Questions', 'Collection', 'Poll', 'Assignment', 'Outside tool'] as const),
  ...(['From the library', 'From another course'] as const),
];

/** All of it in the window: a browser's rounding can leave a hair of it out. */
const WHOLE = 0.99;

test.skip(noMockApi, 'signs in through the mock API');

test('a coach is added by its embed code, with the keyboard alone', async ({ page, signInAs }) => {
  const modules = new ModulesPage(page);
  const { courses } = modules;
  const { dialog } = courses;
  await signInAs('author');
  await modules.open(COURSES.divided);
  // The page starts to react a moment after the shell around it, and a press before that does nothing.
  await expect(async () => {
    await modules.addItemTo(D.practice).press('Enter', { timeout: 500 });
    await expect(dialog).toBeVisible({ timeout: 500 });
  }).toPass();
  await expect(dialog.getByText('Add content')).toBeFocused();
  await expectSound(page);

  await courses.tile('Coach').press('Enter');
  await expect(courses.dialogField('Link')).toBeFocused();
  await expect(dialog.getByText(`In ${D.practice}`, { exact: true })).toBeVisible();
  await courses.dialogButton('Back').press('Enter');
  await expect(courses.tile('Coach')).toBeFocused();

  await courses.tile('Coach').press('Enter');
  await courses.dialogButton('Embed code').press('Enter');
  await courses.dialogField('Embed code').fill(CODE);
  await expect(courses.dialogField('Embed code')).toHaveValue(CALL);
  await courses.dialogField('Name').fill('First call');
  const microphone = dialog.getByRole('switch', { name: /microphone and camera/ });
  await expect(microphone).not.toBeChecked();
  await expect(dialog.getByText(/Only turn it on for a site you trust/)).toBeVisible();
  await microphone.press('Space');
  await expect(microphone).toBeChecked();
  await expect(dialog.getByText('Coach, embed code')).toBeVisible();
  await expect(dialog.getByText(`First call, in ${D.practice}`)).toBeVisible();
  await expectSound(page);
  await courses.dialogField('Name').press('Enter');
  await expect(dialog.getByText(`First call added to ${D.practice}.`)).toBeVisible();
  await courses.dialogButton('Done').press('Enter');
  await expect(modules.item('First call')).toContainText('Coach');
});

test('every kind can be reached at every size', async ({ page, signInAs, isMobile }) => {
  const modules = new ModulesPage(page);
  const { courses } = modules;
  await signInAs('author');
  await modules.open(COURSES.divided);
  const add = modules.addItemTo(D.practice);
  await add.click();
  await expect(courses.dialog).toBeVisible();
  const covered = courses.main.locator('[inert] [data-module]');
  await expect(covered.first()).toBeAttached();
  await expect(
    courses.main.locator('[inert]').getByText('New module', { exact: true }),
  ).toBeAttached();
  for (const { width, height } of isMobile ? [] : [...SIZES, ...EDGE_SIZES]) {
    await page.setViewportSize({ width, height });
    await expectSound(page);
  }
  for (const kind of KINDS) {
    await courses.tile(kind).scrollIntoViewIfNeeded();
    await expect(courses.tile(kind)).toBeInViewport({ ratio: WHOLE });
    await expectTouchTarget(courses.tile(kind), kind);
  }
  await page.keyboard.press('Escape');
  await expect(courses.dialog).toBeHidden();
  await expect(covered).toHaveCount(0);
  await expect(add).toBeFocused();
  await expect(courses.button('New module')).toBeEnabled();
});

test('only the chosen one of link and embed code is a white key', async ({ page, signInAs }) => {
  const modules = new ModulesPage(page);
  const { courses } = modules;
  await signInAs('author');
  await modules.open(COURSES.divided);
  await courses.startItem(D.practice, 'Coach');

  const noFill = 'rgba(0, 0, 0, 0)';
  await expect(courses.dialogButton('Embed code')).toHaveCSS('background-color', noFill);
  await expect(courses.dialogButton('Link')).not.toHaveCSS('background-color', noFill);
});

test('a phone on its side has the way back first, clear of the edge', async ({
  page,
  signInAs,
}) => {
  const modules = new ModulesPage(page);
  const { courses } = modules;
  await signInAs('author');
  await modules.open(COURSES.divided);
  await page.setViewportSize({ width: 844, height: 390 });
  await courses.startItem(D.practice, 'Coach');

  const back = await courses.dialogButton('Back').boundingBox();
  const title = await courses.dialog.getByRole('heading', { name: 'Add a coach' }).boundingBox();
  expect(back?.x).toBeGreaterThanOrEqual(16);
  expect(title?.x).toBeGreaterThanOrEqual((back?.x ?? 0) + (back?.width ?? 0) + 8);
  await expect(courses.dialogButton('Close')).toBeHidden();
  await expect(courses.dialogButton('Add coach')).toBeInViewport({ ratio: WHOLE });
});
