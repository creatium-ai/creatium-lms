import { expect, test } from '../../../fixtures/learner';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { announce } from '../../../helpers/announcements-api';
import { atEverySize } from '../../../helpers/every-size';
import { pickTheme } from '../../../helpers/learner-theme';
import { noMockApi } from '../../../helpers/mock-api';
import { MODULE_COURSES } from '../../../mock-api/module-courses';
import { LearnerPage } from '../../../pages/learner-page';

test.skip(noMockApi, 'signs in through the mock API');

const NEWEST = 'A new lesson on questions';
const courseId = MODULE_COURSES.grown;

for (const theme of ['atlas', 'paper', 'studio'] as const) {
  test(`a learner reads the newest announcement and all of them in ${theme}`, async ({
    page,
    signInAs,
    request,
  }) => {
    const learner = new LearnerPage(page);
    await pickTheme(request, await signInAs('it-admin'), theme);
    const token = await signInAs('modules-learner');
    await announce(request, token, { courseId, count: 3 });
    await learner.openCourse(courseId);
    await expect(learner.main.getByText(NEWEST)).toBeVisible();

    await learner.button(theme === 'studio' ? /^Announcement:/ : 'All announcements').click();
    const all = page.getByRole('dialog', { name: 'Announcements' });
    await expect(all.getByRole('heading', { level: 3 })).toHaveText([
      NEWEST,
      'The live session moved to Friday',
      'Welcome',
    ]);
    await expectNoA11yViolations(page);
    await page.keyboard.press('Escape');
    await expect(all).toHaveCount(0);
  });

  test(`the announcement fits every size in ${theme}`, async ({
    page,
    signInAs,
    request,
    isMobile,
  }) => {
    test.skip(isMobile, 'sets its own sizes');
    test.setTimeout(240_000);
    const learner = new LearnerPage(page);
    await pickTheme(request, await signInAs('it-admin'), theme);
    const token = await signInAs('modules-learner');
    await announce(request, token, { courseId, count: 1 });
    await learner.openCourse(courseId);
    await atEverySize(page, () => expect(learner.main.getByText(NEWEST)).toBeVisible());
  });
}

for (const theme of ['atlas', 'paper'] as const) {
  test(`in a course of one page the announcement is above the title in ${theme}`, async ({
    page,
    signInAs,
    request,
    isMobile,
  }) => {
    test.skip(isMobile, 'sets its own sizes');
    const learner = new LearnerPage(page);
    await pickTheme(request, await signInAs('it-admin'), theme);
    const token = await signInAs('book-learner');
    await announce(request, token, { courseId: MODULE_COURSES.book, count: 1 });
    await learner.openCourse(MODULE_COURSES.book);
    await atEverySize(page, async () => {
      await expect(learner.main.getByRole('article').first()).toBeVisible();
      const news = await learner.main.getByRole('region', { name: 'Announcement' }).boundingBox();
      const title = await learner.main.getByRole('heading', { level: 1 }).boundingBox();
      expect(news!.y + news!.height, 'the announcement ends above the title').toBeLessThanOrEqual(
        title!.y,
      );
    });
  });
}

test('a course without an announcement says nothing about them', async ({ page, signInAs }) => {
  const learner = new LearnerPage(page);
  await signInAs('modules-learner');
  await learner.openCourse(courseId);
  await expect(learner.main.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(learner.main.getByText('nnouncement')).toHaveCount(0);
});
