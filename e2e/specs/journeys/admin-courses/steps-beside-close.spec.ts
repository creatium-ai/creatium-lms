import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';
import { COURSES } from '../../../mock-api/courses-data';
import { COURSES_PATH, CoursesPage } from '../../../pages/courses-page';

const NAME = 'New product tour';
const LAST_STEP = 'Review and publish';
const CLOSE = 'Leave this course';
const WIDTHS = [320, 340, 360, 375, 380, 390, 430, 600, 768, 1024, 1280];
// Less than this between the two reads as one shape.
const ROOM = 8;

test.skip(noMockApi, 'signs in through the mock API');

const boxOf = async (part: Locator) => {
  const box = await part.boundingBox();
  if (box === null) {
    throw new Error('it is not drawn');
  }
  return box;
};

/** The steps end before the way out begins. */
async function expectApart(page: Page, close: Locator): Promise<void> {
  const steps = page.getByRole('navigation', { name: 'Steps' }).getByRole('button');
  for (const width of WIDTHS) {
    await test.step(`${width} px`, async () => {
      await page.setViewportSize({ width, height: 800 });
      await expect(async () => {
        const last = await boxOf(steps.last());
        const { x } = await boxOf(close);
        expect(x - (last.x + last.width), 'room between the two').toBeGreaterThanOrEqual(ROOM);
      }).toPass({ timeout: 5000 });
    });
  }
}

test('the steps of a new course never touch the close button', async ({ page, signInAs }) => {
  const courses = new CoursesPage(page);
  await signInAs('author');
  await courses.startCourse(NAME);
  await expectApart(page, courses.button(CLOSE));
  // Between two presses, as the second of a quick pair counts as a double tap.
  await courses.heading('What comes first?').click();
  await courses.button(LAST_STEP).click();
  await expect(courses.details.getByText(NAME, { exact: true })).toBeVisible();
  await expect(courses.button(LAST_STEP)).toHaveAttribute('aria-current', 'step');
  await expectApart(page, courses.button(CLOSE));
});

test('nor do those of a saved draft', async ({ page, signInAs }) => {
  const courses = new CoursesPage(page);
  await signInAs('author');
  await courses.open(`${COURSES_PATH}/${COURSES.empty}/publish`);
  await expect(courses.button(LAST_STEP)).toHaveAttribute('aria-current', 'step');
  await expectApart(page, page.getByRole('link', { name: CLOSE }));
});
