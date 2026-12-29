import { expect, test } from '../../../fixtures/test';
import { controlCourses } from '../../../helpers/courses-api';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { noMockApi } from '../../../helpers/mock-api';
import { EDGE_SIZES, SIZES } from '../../../helpers/sizes';
import { expectSound } from '../../../helpers/sound';
import { expectTouchTarget } from '../../../helpers/targets';
import { COURSES } from '../../../mock-api/courses-data';
import { COURSES_PATH, CoursesPage } from '../../../pages/courses-page';

/** One video, never divided: the course itself says what it opens, but not which revision. */
const ID = COURSES.draft;

test.skip(noMockApi, 'signs in through the mock API');

test('a draft whose lesson could not be read is published only once it is', async ({
  page,
  request,
  signInAs,
  isMobile,
}) => {
  const courses = new CoursesPage(page);
  const token = await signInAs('author');
  const blocked = courses.main.getByText(/could not be loaded, so it cannot be published/);
  const again = courses.button('Try again');

  await test.step('it says so, offers another try and nothing that publishes', async () => {
    await controlCourses(request, token, { op: 'refuse_modules' });
    await courses.open(`${COURSES_PATH}/${ID}/publish`);
    await expect(blocked).toBeVisible();
    await expect(courses.button('Publish')).toHaveCount(0);
    await expect(courses.button('Save as draft')).toBeVisible();
    if (isMobile) {
      await expectTouchTarget(again, 'Try again');
    }
    await expectSound(page);
  });

  await test.step('it can be read at every size', async () => {
    const before = page.viewportSize();
    for (const size of [...SIZES, ...EDGE_SIZES]) {
      await page.setViewportSize(size);
      await expect(blocked).toBeVisible();
      await expect(again).toBeVisible();
      await expectNoHorizontalOverflow(page);
    }
    await page.setViewportSize(before ?? { width: 1280, height: 720 });
  });

  await test.step('another try shows the lesson, and publishes it', async () => {
    await again.click();
    await expect(blocked).toHaveCount(0);
    await courses.main.getByRole('region', { name: 'Curriculum' }).click();
    await courses.button('Publish').click();
    await expect(page).toHaveURL(new RegExp(`${ID}/published$`));
  });
});
