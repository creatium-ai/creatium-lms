import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { COURSES } from '../../../mock-api/courses-data';
import { COURSES_PATH, CoursesPage } from '../../../pages/courses-page';

const NAME = 'New product tour';

test.skip(noMockApi, 'signs in through the mock API');
test.setTimeout(120_000);

/** The steps as they are drawn. A step that is done has a check mark in place of its number. */
const stepsOf = (page: Page) =>
  page.getByRole('navigation', { name: 'Steps' }).locator('ol').getByRole('button', {
    includeHidden: true,
  });

const WHOLE_PIXEL = 1;
type Box = Awaited<ReturnType<ReturnType<Page['locator']>['boundingBox']>>;
const rightOf = (box: Box): number => (box === null ? Number.NaN : box.x + box.width);

const EMPTY = ['Details', '2Content', '3Review and publish'];

/** The buttons end where the page's own column does; on a phone held sideways, in the window. */
async function expectInColumn(page: Page, courses: CoursesPage): Promise<void> {
  // Sideways the bar is laid out as part of the page and has no box of its own.
  // While the page arrives, the browser can hold the next version of it hidden beside this one.
  const bar = await courses.main.locator('[data-step-buttons]').boundingBox();
  const column = bar ?? { x: 0, y: 0, height: 0, width: page.viewportSize()?.width ?? 0 };
  const button = await courses.button('Add content').boundingBox();
  expect(rightOf(button)).toBeLessThanOrEqual(rightOf(column) + WHOLE_PIXEL);
}

/** What the last step looks like at every size while nothing is in the course. */
const expectAddFirst = (page: Page, courses: CoursesPage) =>
  atEverySize(page, async () => {
    await expect(stepsOf(page)).toHaveText(EMPTY);
    await expect(courses.button('Add content')).toHaveAttribute('data-variant', 'primary');
    await expect(courses.button(/^Save/)).toHaveAttribute('data-variant', 'secondary');
    await expect(courses.button('Publish')).toHaveCount(0);
    await expectInColumn(page, courses);
  });

test('a new course with nothing in it asks for content first', async ({ page, signInAs }) => {
  const courses = new CoursesPage(page);
  await signInAs('author');
  await courses.startCourse(NAME);
  // Between two presses, as the second of a quick pair counts as a double tap.
  await courses.heading('What comes first?').click();
  await courses.button('Review and publish').click();
  await expectAddFirst(page, courses);

  await courses.details.getByText(NAME, { exact: true }).click();
  await courses.button('Add content').click();
  await expect(courses.heading('What comes first?')).toBeFocused();
  await courses.addPage('https://learn.example.org/tour');
  await courses.toPreview(NAME);
  await expect(stepsOf(page)).toHaveText(['Details', 'Content', '3Review and publish']);
  await expect(courses.button('Add content')).toHaveCount(0);
  await expect(courses.button('Publish')).toHaveAttribute('data-variant', 'primary');
});

test('a saved draft with nothing in it does the same', async ({ page, signInAs }) => {
  const courses = new CoursesPage(page);
  await signInAs('author');
  await courses.open(`${COURSES_PATH}/${COURSES.empty}/publish`);
  await expectAddFirst(page, courses);
  await courses.main.getByRole('heading', { name: 'Curriculum' }).click();
  await courses.button('Add content').click();
  await expect(page).toHaveURL(new RegExp(`${COURSES.empty}/content$`));
});
