import { expect, test } from '../../../fixtures/test';
import { controlCourses } from '../../../helpers/courses-api';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { expectPagerOnOneLine } from '../../../helpers/pager';
import { expectSound } from '../../../helpers/sound';
import { expectTouchTarget } from '../../../helpers/targets';
import { CoursesPage, COURSES_PATH, OWN_PATH } from '../../../pages/courses-page';

test.skip(noMockApi, 'signs in through the mock API');

/** How many courses the foot says there are. */
async function totalOf(courses: CoursesPage): Promise<number> {
  const range = courses.pages.getByText(/ of \d+$/).first();
  return Number(/\d+$/.exec((await range.textContent()) ?? '')?.[0]);
}

/** Nothing lies over the top of the first course, such as the bar of a phone. */
const isFirstUncovered = (courses: CoursesPage): Promise<boolean> =>
  courses.cards.first().evaluate((card) => {
    const { left, top, width } = card.getBoundingClientRect();
    const seen = document.elementFromPoint(left + width / 2, top + 4);
    return seen !== null && (card.contains(seen) || seen.contains(card));
  });

test('the foot of the list says where one is, and how many there are', async ({
  page,
  signInAs,
  isMobile,
}) => {
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.open();
  const total = await totalOf(courses);
  expect(total).toBeGreaterThan(25);

  await test.step('the first of the pages', async () => {
    await expect(courses.pages).toContainText(`1\u201325 of ${total}`);
    await expect(courses.pages).toContainText('Page 1 of 2');
    await expect(courses.pages.getByText('Showing')).toBeVisible({ visible: !isMobile });
    await expect(courses.button('Previous page')).toBeDisabled();
    await expectSound(page);
    if (isMobile) {
      const size = courses.pages.getByRole('combobox', { name: 'Rows per page' });
      await expectTouchTarget(size, 'rows per page');
      await expectTouchTarget(courses.button('Next page'), 'next page');
    }
  });

  await test.step('the last holds the rest, also after a reload', async () => {
    await courses.button('Next page').click();
    await expect(courses.pages).toContainText('Page 2 of 2');
    await expect(courses.cards).toHaveCount(total - 25);
    await page.reload();
    await expect(courses.pages).toContainText(`26\u2013${total} of ${total}`);
    await expect(courses.button('Next page')).toBeDisabled();
  });

  await test.step('a turned page starts at its first course, under nothing', async () => {
    await courses.button('Previous page').click();
    await expect(courses.cards).toHaveCount(25);
    await expect(courses.cards.first()).toBeInViewport();
    expect(await isFirstUncovered(courses)).toBe(true);
    await courses.button('Next page').click();
    await expect(courses.pages).toContainText('Page 2 of 2');
  });

  await test.step('a page of 50 holds them all, and starts at the first', async () => {
    await courses.chooseSize('50');
    await expect(page).toHaveURL(new RegExp(`${COURSES_PATH}\\?size=50$`));
    await expect(courses.cards).toHaveCount(total);
    await expect(courses.pages).toContainText('Page 1 of 1');
  });

  await test.step('Back leads to the page before', async () => {
    await page.goBack();
    await expect(courses.pages).toContainText('Page 2 of 2');
  });
});

test('a search and the filters stay with a page and its size, and start at the first', async ({
  page,
  signInAs,
}) => {
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.open(`${COURSES_PATH}?view=list&size=50`);
  await courses.chooseSize('25');
  await courses.button('Next page').click();
  await expect(page).toHaveURL(/after=.*page=2.*view=list/);
  await courses.search.fill('part');
  await expect(page).toHaveURL(new RegExp(`${COURSES_PATH}\\?q=part&view=list$`));
  await expect(courses.pages).toContainText('1\u201325 of 30');
  await courses.button('Next page').click();
  await expect(page).toHaveURL(/\?q=part&after=.*&page=2&view=list$/);
  await expect(courses.pages).toContainText('26\u201330 of 30');
  await courses.filter('Status').click();
  await courses.option('Published').click();
  await expect(page).toHaveURL(new RegExp(`${COURSES_PATH}\\?q=part&status=published&view=list$`));
  await expect(courses.pages).toContainText(/1\u201320 of 20/);
  await expect(courses.pages.getByRole('button')).toHaveCount(0);
});

test('a link saved before pages had numbers still opens its page', async ({ page, signInAs }) => {
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.open();
  await courses.button('Next page').click();
  await expect(courses.pages).toContainText('Page 2 of 2');
  // A card gets its numbers a moment after it is drawn, and is read with them.
  await expect(courses.cards.first()).toContainText(/learners?\b/);
  const first = (await courses.cards.first().textContent()) ?? '';
  const saved = new URL(page.url());
  saved.searchParams.delete('page');
  await page.evaluate(() => window.sessionStorage.clear());
  await courses.open(`${saved.pathname}${saved.search}`);
  await expect(courses.cards.first()).toHaveText(first);
  await expect(courses.pages).toContainText('courses on this page');
  await courses.button('First page').click();
  await expect(courses.pages).toContainText('Page 1 of 2');
});

test('a page link that went stale shows the first page and says so', async ({ page, signInAs }) => {
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.open(`${COURSES_PATH}?after=nonsense&page=7`);
  await expect(courses.main.getByText(/no longer exists, so this is the first page/)).toBeVisible();
  await expect(courses.pages).toContainText('Page 1 of 2');
  await expect(page).toHaveURL(new RegExp(`${COURSES_PATH}$`));
});

test('the numbers are where the courses are listed, not under the categories', async ({
  page,
  signInAs,
  request,
}) => {
  const courses = new CoursesPage(page);
  await controlCourses(request, await signInAs('admin'), { op: 'file' });
  await courses.open();
  await expect(courses.main.getByRole('region', { name: 'Sales' })).toBeVisible();
  await expect(courses.pages).toHaveCount(0);
  await courses.look('List').click();
  await expect(courses.pages).toContainText('Page 1 of 2');
  await courses.open(`${COURSES_PATH}?category=Sales`);
  await expect(courses.pages).toContainText(/\d+ of \d+/);
});

test('what is assigned on its own has the same foot', async ({ page, signInAs }) => {
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.open(OWN_PATH);
  await expect(courses.cards.first()).toBeVisible();
  const listed = await courses.cards.count();
  await expect(courses.pages).toContainText(`1\u2013${listed} of ${listed}`);
  await expectSound(page);
});

test('the foot is one line at every size', async ({ page, signInAs, isMobile }) => {
  test.skip(isMobile, 'sets its own sizes');
  test.slow();
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.open(`${COURSES_PATH}?view=list`);
  await atEverySize(page, async () => {
    await courses.pages.scrollIntoViewIfNeeded();
    await expectPagerOnOneLine(courses.pages);
  });
});
