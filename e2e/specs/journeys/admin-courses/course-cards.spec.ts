import type { Locator } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { courseRequests } from '../../../helpers/courses-api';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { linesOf } from '../../../helpers/one-line';
import { expectSound } from '../../../helpers/sound';
import { cutOff } from '../../../helpers/table-fit';
import { CLASS } from '../../../mock-api/courses-data';
import { CoursesPage, COURSES_PATH, OWN_PATH } from '../../../pages/courses-page';

const LONG = 240_000;
/** Three of the 25 in this class are deactivated, and do not count. 19 of the others are done. */
const LEARN = /1 module · 22\slearners/;
const SHARE = /^86%\sdone$/;
const DRAFT = 'Discovery calls, part 1';
/** How far things may stand apart and still look level. */
const SLACK_PX = 1;

test.skip(noMockApi, 'signs in through the mock API');

const heightOf = async (part: Locator): Promise<number> => (await part.boundingBox())?.height ?? 0;
const middleOf = async (part: Locator): Promise<number> => {
  const box = await part.boundingBox();
  return box ? box.y + box.height / 2 : Number.NaN;
};

test('a card says how many learn the course and how far they are, or that it is a draft', async ({
  page,
  signInAs,
  request,
}) => {
  const courses = new CoursesPage(page);
  const token = await signInAs('admin');
  await courses.open();

  await test.step('a published course has its learners and their share', async () => {
    const card = courses.course(CLASS.title);
    await expect(card).toContainText(LEARN);
    await expect(card.getByText(SHARE)).toBeVisible();
    await expect(card).not.toContainText('Published');
    await expect(courses.course('Discovery calls, part 3')).toContainText(/No\slearners\syet/);
  });

  await test.step('a draft is marked as one', async () => {
    const card = courses.course(DRAFT);
    await expect(card.getByText('Draft', { exact: true })).toBeVisible();
    await expect(card).not.toContainText('done');
    await expectSound(page);
  });

  await test.step('one question brings the numbers of the whole page', async () => {
    const asked = (await courseRequests(request, token)).filter((line) =>
      line.includes('/progress/courses'),
    );
    expect(asked).toHaveLength(1);
  });

  await test.step('a title too long for a card ends after two lines', async () => {
    await courses.open(`${OWN_PATH}?q=Handling Donau`);
    const title = courses.main.getByTitle(/^Handling Donau/);
    await expect(title).toBeVisible();
    const lines = await title.evaluate(
      (name) => name.clientHeight / Number.parseFloat(getComputedStyle(name).lineHeight),
    );
    expect(Math.round(lines)).toBe(2);
    await expectSound(page);
  });
});

test('someone who may not know the numbers has cards as tall as the others', async ({
  page,
  signInAs,
}) => {
  const courses = new CoursesPage(page);
  const card = courses.course(CLASS.title);
  await signInAs('admin');
  await courses.open();
  await expect(card.getByText(SHARE)).toBeVisible();
  const withNumbers = await heightOf(card);

  await signInAs('author');
  await courses.open();
  await expect(card).toContainText('1 module');
  await expect(card).not.toContainText('learners');
  expect(Math.abs((await heightOf(card)) - withNumbers)).toBeLessThanOrEqual(SLACK_PX);
});

test('cards or rows is one press on the page, and the address keeps it', async ({
  page,
  signInAs,
  isMobile,
}) => {
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.open(`${COURSES_PATH}?q=discovery`);
  await expect(courses.look('Cards')).toHaveAttribute('aria-pressed', 'true');

  await courses.look('List').focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\?q=discovery&view=list$/);
  await expect(courses.look('List')).toHaveAttribute('aria-pressed', 'true');
  await expect(courses.look('List')).toBeFocused();
  const table = courses.main.getByRole('table', { name: 'Courses' });
  await expect(isMobile ? courses.cards.first() : table).toBeVisible();
  await expectSound(page);

  await courses.look('Cards').click();
  await expect(page).toHaveURL(/\?q=discovery$/);
  await expect(courses.course(CLASS.title)).toContainText(LEARN);
});

test('the cards and the row above them fit at every size', async ({ page, signInAs, isMobile }) => {
  test.skip(isMobile, 'sets its own sizes');
  test.setTimeout(LONG);
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.open();
  await atEverySize(page, async () => {
    const card = courses.course(CLASS.title);
    await expect(card.getByText(SHARE)).toBeVisible();
    const facts = await middleOf(card.getByText(LEARN));
    expect(Math.abs((await middleOf(card.getByText(SHARE))) - facts)).toBeLessThanOrEqual(SLACK_PX);
    const status = await middleOf(courses.filter('Status'));
    expect(Math.abs((await middleOf(courses.look('List'))) - status)).toBeLessThanOrEqual(SLACK_PX);
  });
});

test('the facts of a card stay on one line, and are read out in full', async ({
  page,
  signInAs,
  isMobile,
}) => {
  test.skip(isMobile, 'sets its own sizes');
  test.setTimeout(LONG);
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.open(OWN_PATH);
  const facts = courses.course('Data privacy').getByText(/^Web page · 110\slearners$/);
  await atEverySize(page, async () => {
    await expect(facts).toBeVisible();
    expect(await linesOf(facts)).toEqual([1]);
  });
});

test('as rows, no column is cut off and no date breaks at any size', async ({
  page,
  signInAs,
  isMobile,
}) => {
  test.skip(isMobile, 'sets its own sizes');
  test.setTimeout(LONG);
  const courses = new CoursesPage(page);
  const table = courses.main.getByRole('table', { name: 'Courses' });
  await signInAs('admin');
  await courses.open(`${COURSES_PATH}?view=list`);
  await atEverySize(page, async () => {
    await expect(table.or(courses.cards.first())).toBeVisible();
    if (await table.isVisible()) {
      expect(await cutOff(table), 'cut off').toBeLessThanOrEqual(0);
      const dates = await linesOf(table.locator('tbody time'));
      expect(Math.max(...dates), 'lines of a date').toBe(1);
    }
  });
});
