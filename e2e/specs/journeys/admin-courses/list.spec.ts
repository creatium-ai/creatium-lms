import { expect, test } from '../../../fixtures/test';
import { controlCourses } from '../../../helpers/courses-api';
import { noMockApi } from '../../../helpers/mock-api';
import { EDGE_SIZES, SIZES } from '../../../helpers/sizes';
import { expectSound } from '../../../helpers/sound';
import { expectTouchTarget } from '../../../helpers/targets';
import { OWN_PICTURE, PICTURED } from '../../../mock-api/courses-data';
import { BROKEN_REQUEST_ID } from '../../../mock-api/personas';
import { CoursesPage, COURSES_PATH, OWN_PATH } from '../../../pages/courses-page';

const PAGE_SIZE = 25;

test.skip(noMockApi, 'signs in through the mock API');

test('an admin finds a course by paging, searching and filtering', async ({
  page,
  signInAs,
  isMobile,
}) => {
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.open();

  await test.step('the first page is full, sound and easy to tap', async () => {
    await expect(courses.heading('Your courses')).toBeVisible();
    await expect(courses.cards).toHaveCount(PAGE_SIZE);
    await expectSound(page);
    if (isMobile) {
      await expectTouchTarget(courses.search, 'search');
      await expectTouchTarget(courses.button('New course'), 'new course');
      await expectTouchTarget(courses.button('Next page'), 'next page');
      await expectTouchTarget(courses.look('Cards'), 'cards');
      await expectTouchTarget(courses.look('List'), 'list');
    }
  });

  await test.step('every card draws a picture that loaded', async () => {
    const pictures = courses.cards.locator('img');
    const loaded = () =>
      pictures.evaluateAll(
        (all: HTMLImageElement[]) => all.filter((one) => one.naturalWidth > 0).length,
      );
    await expect.poll(loaded).toBe(PAGE_SIZE);
    const sources = await pictures.evaluateAll((all: HTMLImageElement[]) =>
      all.map((one) => one.getAttribute('src') ?? ''),
    );
    const defaults = sources.filter((src) => src.endsWith('.webp'));
    expect(defaults).toHaveLength(PAGE_SIZE);
    expect(new Set(defaults).size, 'more than one default picture is in use').toBeGreaterThan(1);
  });

  await test.step('Next shows the rest and moves focus to them; Previous goes back', async () => {
    const first = await courses.cards.first().getAttribute('href');
    await courses.button('Next page').click();
    await expect(page).toHaveURL(/after=/);
    await expect(courses.cards.first()).not.toHaveAttribute('href', first ?? '');
    await expect(courses.main.getByRole('list', { name: 'Courses' })).toBeFocused();
    await courses.button('Previous page').click();
    await expect(courses.cards.first()).toHaveAttribute('href', first ?? '');
  });

  await test.step('typing searches, and the address can be shared', async () => {
    await courses.search.fill('joining');
    await expect(courses.cards).toHaveCount(1);
    await expect(page).toHaveURL(/\?q=joining$/);
    await expect(courses.course('Joining the team')).toContainText(/2 modules.*Draft/);
  });

  await test.step('nothing found says so and offers a way out', async () => {
    await courses.filter('Status').click();
    await courses.option('Published').click();
    await expect(courses.main.getByText('No courses match')).toBeVisible();
    await expectSound(page);
    await courses.link('Clear search and filters').click();
    await expect(courses.cards).toHaveCount(PAGE_SIZE);
    await expect(courses.search).toHaveValue('');
  });

  await test.step('the same courses as rows', async () => {
    await courses.look('List').click();
    // A table on a wide screen, a list on a phone. Only one is drawn.
    const table = courses.main.getByRole('table', { name: 'Courses' });
    await expect(isMobile ? courses.cards.first() : table).toBeVisible();
    await expect(page).toHaveURL(/view=list/);
    await expectSound(page);
  });
});

test('a course that opens one thing is behind the library, and opens as before', async ({
  page,
  signInAs,
}) => {
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.open(`${COURSES_PATH}?q=closing`);
  await expect(courses.main.getByText('No courses match')).toBeVisible();
  await courses.open(`${COURSES_PATH}/library`);
  await courses.button('On their own').click();
  await expect(page).toHaveURL(new RegExp(`${OWN_PATH}$`));
  await expect(courses.button('On their own')).toHaveAttribute('aria-pressed', 'true');
  const own = courses.course(PICTURED.title);
  await expect(own.locator('img')).toHaveAttribute('src', OWN_PICTURE);
  await expectSound(page);
  await own.click();
  await expect(courses.heading(PICTURED.title)).toBeVisible();
});

test('courses are grouped by category', async ({ page, signInAs, request, isMobile }) => {
  const courses = new CoursesPage(page);
  await controlCourses(request, await signInAs('admin'), { op: 'file' });
  await courses.open();
  const sales = courses.main.getByRole('region', { name: 'Sales' });
  await expect(sales.getByRole('listitem').filter({ visible: true })).toHaveCount(isMobile ? 4 : 3);
  await expectSound(page);
  await sales.getByRole('link', { name: 'See all: Sales' }).click();
  await expect(page).toHaveURL(/\?category=Sales$/);
  await expect(courses.course('Discovery calls, part 1')).toBeVisible();
  await expect(courses.course('Fire safety, part 1')).toHaveCount(0);
});

test('the list fits every size', async ({ page, signInAs, isMobile }) => {
  test.skip(isMobile, 'sets its own sizes');
  test.slow();
  const courses = new CoursesPage(page);
  await signInAs('admin');
  for (const { name, width, height } of [...SIZES, ...EDGE_SIZES]) {
    await test.step(name, async () => {
      await page.setViewportSize({ width, height });
      await courses.open();
      await expect(courses.button('New course')).toBeInViewport();
      await expectSound(page);
      await courses.open(`${COURSES_PATH}?view=list`);
      await expectSound(page);
    });
  }
});

test('when courses cannot be read the page says why and tries again', async ({
  page,
  signInAs,
  request,
}) => {
  const courses = new CoursesPage(page);
  const token = await signInAs('admin');
  await controlCourses(request, token, { op: 'fail', mode: 'broken' });
  await courses.open();
  await expect(courses.main.getByText('Courses could not be shown')).toBeVisible();
  await expect(courses.main.getByText(BROKEN_REQUEST_ID)).toBeVisible();
  await expectSound(page);
  await controlCourses(request, token, { op: 'fail', mode: null });
  await courses.button('Try again').click();
  await expect(courses.cards).toHaveCount(PAGE_SIZE);
});
