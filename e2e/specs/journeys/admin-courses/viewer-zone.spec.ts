import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { COURSES } from '../../../mock-api/courses-data';
import { MODULE_COURSES } from '../../../mock-api/module-courses';
import { CoursesPage, COURSES_PATH } from '../../../pages/courses-page';

test.skip(noMockApi, 'signs in through the mock API');

test.describe('far east of UTC, where the next day has begun', () => {
  test.use({ timezoneId: 'Pacific/Kiritimati' });

  test('an admin reads when someone completed a course by their own calendar', async ({
    page,
    signInAs,
  }) => {
    const courses = new CoursesPage(page);
    await signInAs('admin');
    await courses.openCourse(COURSES.crowded);
    await courses.openTab('People');
    // The API says 1 December, 15:30 UTC, and 2 November, 10:00 UTC.
    await expect(courses.learners).toContainText('Completed 2 Dec 2026');
    await expect(courses.learners).toContainText('3 Nov 2026');
    await expectSound(page);
  });

  test('an author reads when a course changed the same way', async ({
    page,
    signInAs,
    isMobile,
  }) => {
    test.skip(isMobile, 'a phone does not show it');
    const courses = new CoursesPage(page);
    await signInAs('author');
    await courses.open(`${COURSES_PATH}?view=list`);
    await expect(courses.main.getByRole('cell', { name: '3 Nov 2026' }).first()).toBeVisible();
    await expect(courses.main.getByRole('cell', { name: '2 Nov 2026' })).toHaveCount(0);
    await expectSound(page);
  });
});

test.describe('far west of UTC, where it is still the day before', () => {
  test.use({ timezoneId: 'Pacific/Pago_Pago' });

  test('a learner and an admin both read their own calendar', async ({ page, signInAs }) => {
    const courses = new CoursesPage(page);
    await signInAs('modules-learner');
    await page.goto(`/courses/${MODULE_COURSES.grown}`);
    // The API says 8 December, 09:00 UTC.
    await expect(page.getByRole('main')).toContainText('Completed 7 Dec 2026');
    await signInAs('admin');
    await courses.openCourse(COURSES.crowded);
    await courses.openTab('People');
    await expect(courses.learners).toContainText('1 Nov 2026');
    await expectSound(page);
  });
});
