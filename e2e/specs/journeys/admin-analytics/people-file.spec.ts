import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { controlCourses } from '../../../helpers/courses-api';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { linesOf } from '../../../helpers/one-line';
import { expectSound } from '../../../helpers/sound';
import { expectTouchTarget } from '../../../helpers/targets';
import { UNITS } from '../../../mock-api/org-tree-data';
import { CoursesPage, REPORT_PATH } from '../../../pages/courses-page';

test.skip(noMockApi, 'signs in through the mock API');

const PHONE = 600;
const CHOICES = ['All learners', 'Done', 'Overdue', 'Not done', 'Not started'];
const EVERYONE = 'Everyone, in every course, as of today';

const choice = (page: Page, name: string) => page.getByRole('menuitem', { name, exact: true });

/** The file a choice of the menu saves, its lines as cells. */
async function exported(page: Page, courses: CoursesPage, name: string) {
  const saved = page.waitForEvent('download');
  await courses.button('Export').click();
  await choice(page, name).click();
  const file = await saved;
  const [header, ...lines] = (await readFile(await file.path(), 'utf8')).trimEnd().split('\r\n');
  const rows = lines.map((line) => line.slice(1, -1).split('","'));
  return { name: file.suggestedFilename(), header, rows };
}
const late = (row: string[]): boolean => row[6] === 'Yes';

test('an admin takes everyone who is late, in any course, as one file', async ({
  page,
  signInAs,
}) => {
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.open(REPORT_PATH);
  const all = await exported(page, courses, 'All learners');
  expect(all.name).toMatch(/^All learners, Everyone-\d{4}-\d\d-\d\d\.csv$/);
  expect(all.header).toMatch(/Name.*Team.*Course.*Status.*Late/);
  expect(new Set(all.rows.map(([, , course]) => course)).size).toBeGreaterThan(1);

  const overdue = await exported(page, courses, 'Overdue');
  expect(overdue.name).toMatch(/^Overdue, Everyone-/);
  expect(overdue.rows.length).toBeGreaterThan(0);
  expect(overdue.rows).toEqual(all.rows.filter(late));
  await expect(courses.button('Export')).toBeFocused();
  await expectSound(page);
});

test('the file is of the team chosen, and the period says nothing about it', async ({
  page,
  signInAs,
}) => {
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.open(REPORT_PATH);
  const everyone = await exported(page, courses, 'All learners');
  await courses.open(`${REPORT_PATH}?team=${UNITS.sales}`);
  const team = await exported(page, courses, 'All learners');
  expect(team.name).toMatch(/^All learners, Sales-/);
  expect(team.rows.length).toBeGreaterThan(0);
  expect(team.rows.length).toBeLessThan(everyone.rows.length);

  await courses.open(`${REPORT_PATH}?team=${UNITS.sales}&days=7`);
  await courses.button('Export').click();
  await expect(choice(page, 'Totals, last 7 days')).toBeVisible();
  await expect(page.getByRole('group', { name: /every course/ })).toHaveAccessibleName(
    'Sales, in every course, as of today',
  );
  await page.keyboard.press('Escape');
  expect((await exported(page, courses, 'All learners')).rows).toEqual(team.rows);
});

test('a manager of one team gets their own people only', async ({ page, signInAs }) => {
  const courses = new CoursesPage(page);
  await signInAs('unit-manager');
  await courses.open(REPORT_PATH);
  await courses.button('Export').click();
  await expect(page.getByText('Your teams, in every course, as of today')).toBeVisible();
  await page.keyboard.press('Escape');
  const { name, rows } = await exported(page, courses, 'All learners');
  expect(name).toMatch(/^All learners, Your teams-/);
  // The 4 and 8 enrollments that the page counts in their two courses.
  expect(rows).toHaveLength(12);
  expect(new Set(rows.map(([, , course]) => course))).toEqual(
    new Set(['Closing a sale', 'Data privacy']),
  );
});

test('a file that would be too long says what helps, and that does', async ({
  pageExpecting,
  request,
  signInAs,
}) => {
  const page = await pageExpecting([/^HTTP 400: \S+\/export/, /status of 400/]);
  const courses = new CoursesPage(page);
  await controlCourses(request, await signInAs('admin'), { op: 'too_many' });
  await courses.open(REPORT_PATH);
  await courses.button('Export').click();
  await choice(page, 'All learners').click();
  const refused = courses.main.getByRole('alert');
  await expect(refused).toHaveText(
    'One file holds up to 10,000 lines, one for each person and course. Choose one team, or only Overdue, then export again.',
  );
  await expectSound(page);
  expect((await exported(page, courses, 'Overdue')).rows.length).toBeGreaterThan(0);
  await expect(refused).toHaveCount(0);
});

test('the menu is whole at every size, and works with the keys alone', async ({
  page,
  signInAs,
  isMobile,
}) => {
  test.slow();
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.open(REPORT_PATH);
  const button = courses.button('Export');
  const teams = courses.main.getByRole('button', { name: /^Team/ });
  await atEverySize(page, async () => {
    const { width } = page.viewportSize()!;
    const [team, file] = [(await teams.boundingBox())!, (await button.boundingBox())!];
    expect([file.y, file.height], 'on the line of the team, as high').toEqual([
      team.y,
      team.height,
    ]);
    await button.focus();
    await page.keyboard.press('Enter');
    const menu = page.getByRole('menu', { name: 'Export' });
    await expect(menu.getByRole('menuitem')).toHaveText([/^Totals, last 30 days$/, ...CHOICES]);
    expect(await linesOf(page.getByText(EVERYONE)), 'the heading is one line').toEqual([1]);
    const box = (await menu.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    if (isMobile && width < PHONE) {
      await expectTouchTarget(button, 'Export');
      for (const name of CHOICES) {
        await expectTouchTarget(choice(page, name), name);
      }
    }
    await page.keyboard.press('End');
    // On a low window the end of the menu is out of view until it is moved to.
    const lastChoice = choice(page, CHOICES[CHOICES.length - 1]);
    await expect(lastChoice).toBeFocused();
    await expect(lastChoice).toBeInViewport({ ratio: 0.99 });
    await page.keyboard.press('Escape');
    await expect(button).toBeFocused();
  });
});

for (const width of [320, 1280]) {
  test(`the button says a file is being made, with no jump at ${width}`, async ({
    page,
    signInAs,
  }) => {
    await page.setViewportSize({ width, height: 720 });
    const courses = new CoursesPage(page);
    await signInAs('admin');
    await courses.open(REPORT_PATH);
    let give = (): void => undefined;
    const held = new Promise<void>((resolve) => (give = resolve));
    await page.route('**/learners/export?*', async (route) => {
      await held;
      await route.continue();
    });
    const before = (await courses.button('Export').boundingBox())!;
    await courses.button('Export').click();
    await choice(page, 'Done').click();
    const busy = courses.button('Exporting');
    await expect(busy).toBeFocused();
    expect((await busy.boundingBox())!.width).toBeCloseTo(before.width, 0);
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('menu')).toHaveCount(0);
    const saved = page.waitForEvent('download');
    give();
    await saved;
    await expect(courses.button('Export')).toBeVisible();
  });
}
