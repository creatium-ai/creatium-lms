import type { Locator } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { controlCourses } from '../../../helpers/courses-api';
import { controlLibrary, usesOf } from '../../../helpers/library-api';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { COURSES } from '../../../mock-api/courses-data';
import { DIVIDED as D } from '../../../mock-api/modules-data';
import { ModulesPage } from '../../../pages/modules-page';

const PRICING = 'Our pricing page';
const POLICY = 'Travel policy';
const PAGE = 20;
const TWO_PAGES = 40;
// The videos and links of the mock library: a course cannot take a coach or a roleplay from here.
const FOR_A_COURSE = 11;
/** What a wide window still shows of the page above and under the dialog, in px. */
const AROUND = 64;
/** However high the window is, the dialog is not higher than this, in px. */
const HIGHEST = 790;

const search = (dialog: Locator) => dialog.getByRole('searchbox', { name: 'Search the library' });

test.skip(noMockApi, 'signs in through the mock API');

test('a long library comes a page at a time', async ({ page, request, signInAs }) => {
  const modules = new ModulesPage(page);
  const { courses } = modules;
  const { dialog } = courses;
  const items = dialog.getByRole('listitem');
  const token = await signInAs('author');
  await controlLibrary(request, token, { op: 'fill', count: TWO_PAGES });
  await modules.open(COURSES.divided);
  await courses.startItem(D.practice, 'From the library');
  await expect(items).toHaveCount(PAGE);
  await expect(modules.leaveLibrary('Cancel')).toBeInViewport();
  await courses.dialogButton('Show more').click();
  await expect(items).toHaveCount(TWO_PAGES);
  await courses.dialogButton('Show more').click();
  await expect(items).toHaveCount(TWO_PAGES + FOR_A_COURSE);
  await expect(courses.dialogButton('Show more')).toHaveCount(0);
  await expect(dialog.getByRole('list', { name: 'Library items' })).toBeFocused();
  await expectSound(page);

  await search(dialog).fill('no such thing');
  await expect(dialog.getByText(/^Nothing found\./)).toBeVisible();
  await search(dialog).fill('Handout 40');
  await expect(items).toHaveCount(1);
  await courses.libraryItem('Handout 40').click();
  await courses.dialogButton('Add lesson').click();
  await modules.leaveLibrary('Done').click();
  await expect(modules.itemMenu('Handout 40')).toBeVisible();
});

test('a course that is deleted no longer counts as one that uses a video', async ({
  page,
  request,
  signInAs,
}) => {
  const modules = new ModulesPage(page);
  const token = await signInAs('author');
  const uses = () => usesOf(request, token, 'Warehouse safety');
  await modules.open(COURSES.divided);
  await modules.addFromLibrary('Warehouse safety', D.practice);
  expect(await uses()).toBe(0);
  await modules.next.click();
  await expect(modules.courses.heading('Review and publish')).toBeVisible();
  expect(await uses()).toBe(1);
  await controlCourses(request, token, { op: 'delete', id: COURSES.divided });
  expect(await uses()).toBe(0);
});

test('the items are side by side, and only they scroll', async ({
  page,
  request,
  signInAs,
  isMobile,
}) => {
  const { courses } = new ModulesPage(page);
  const token = await signInAs('author');
  await controlLibrary(request, token, { op: 'fill', count: PAGE });
  await courses.open(`/admin/courses/${COURSES.divided}/content`);
  await courses.startItem(D.practice, 'From the library');
  const { dialog } = courses;
  const items = dialog.getByRole('listitem');
  await expect(items).toHaveCount(PAGE);
  const sizes = isMobile
    ? [{ width: 390, height: 844, across: 1 }]
    : [
        { width: 1440, height: 900, across: 4 },
        { width: 1440, height: 720, across: 4 },
        { width: 880, height: 900, across: 3 },
        { width: 640, height: 900, across: 2 },
      ];
  for (const { across, ...size } of sizes) {
    await page.setViewportSize(size);
    const tops = await items.evaluateAll((all) =>
      all.map((one) => Math.round(one.getBoundingClientRect().top)),
    );
    expect(tops.filter((top) => top === tops[0])).toHaveLength(across);
    await items.last().scrollIntoViewIfNeeded();
    await expect(search(dialog)).toBeInViewport();
    await expect(dialog.getByRole('combobox', { name: 'Type' })).toBeInViewport();
    await expect(courses.dialogButton('Add lesson')).toBeInViewport();
    const box = await dialog.boundingBox();
    if (!isMobile) {
      expect(box?.height).toBeLessThanOrEqual(Math.min(HIGHEST, size.height - AROUND));
    }
    await expectSound(page);
  }
});

test('a library that failed comes back on another try, and an empty one says so', async ({
  page,
  request,
  signInAs,
}) => {
  const modules = new ModulesPage(page);
  const { courses } = modules;
  const { dialog } = courses;
  const token = await signInAs('author');
  await controlLibrary(request, token, { op: 'fail', on: true });
  await modules.open(COURSES.divided);
  await courses.startItem(D.practice, 'From the library');
  await expect(dialog.getByRole('alert')).toContainText('could not be loaded');
  await controlLibrary(request, token, { op: 'fail', on: false });
  await courses.dialogButton('Try again').click();
  await expect(dialog.getByRole('listitem')).toHaveCount(FOR_A_COURSE);
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  await modules.leaveLibrary('Cancel').click();

  await controlLibrary(request, token, { op: 'empty' });
  await courses.startItem(D.practice, 'From the library');
  await expect(dialog.getByText(/^Nothing in the library yet\./)).toBeVisible();
  await expectSound(page);
});

test('of several items, only the one archived meanwhile is named', async ({
  page,
  request,
  signInAs,
}) => {
  const modules = new ModulesPage(page);
  const { courses } = modules;
  const token = await signInAs('author');
  await modules.open(COURSES.divided);
  await modules.addFromLibrary(PRICING, D.practice);
  await modules.addFromLibrary(POLICY, D.practice);
  await controlLibrary(request, token, { op: 'archive', title: POLICY });
  await modules.next.click();
  const alert = courses.main.getByRole('alert');
  await expect(alert).toContainText(`“${POLICY}” is no longer in the library`);
  await expect(alert).not.toContainText(PRICING);
  await modules.choose(modules.itemMenu(POLICY), 'Remove');
  await modules.next.click();
  await expect(courses.heading('Review and publish')).toBeVisible();
  await courses.main.getByRole('button', { name: /Practice.* lessons?$/ }).click();
  await expect(courses.main.getByText(PRICING)).toBeVisible();
});
