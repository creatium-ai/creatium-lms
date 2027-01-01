import { expect, test } from '../../../fixtures/learner';
import { atEverySize } from '../../../helpers/every-size';
import { pickTheme } from '../../../helpers/learner-theme';
import { change } from '../../../helpers/learning';
import { noMockApi } from '../../../helpers/mock-api';
import { COURSE_IDS } from '../../../mock-api/courses';
import { LearnerPage } from '../../../pages/learner-page';

test.skip(noMockApi, 'changes the learner in the mock API');

const REMOVED = 'You are no longer enrolled in this course';

for (const theme of ['paper', 'atlas', 'studio'] as const) {
  test(`${theme}: a course that was taken away says so in the middle of the page`, async ({
    pageExpecting,
    request,
    signInAs,
    isMobile,
  }) => {
    test.skip(isMobile, 'sets its own sizes');
    const page = await pageExpecting([/HTTP 403: /, /status of 403/]);
    await pickTheme(request, await signInAs('admin'), theme);
    const token = await signInAs('learner');
    const learner = new LearnerPage(page);
    await learner.openCourse(COURSE_IDS.fire);
    await expect(learner.button('Resume video')).toBeVisible();
    await change(request, token, { action: 'remove', courseId: COURSE_IDS.fire });
    await learner.button('Resume video').click();
    await expect(learner.message(REMOVED)).toBeVisible({ timeout: 10_000 });

    const sheet = await learner.message(REMOVED).evaluate((title) => {
      const pane = title.closest('[data-midway]')?.parentElement as Element;
      return getComputedStyle(pane, '::before').content;
    });
    expect(sheet, 'the notice is the only box').toBe('none');

    await atEverySize(page, async () => {
      const offCenter = await learner.message(REMOVED).evaluate((title) => {
        const middle = (element: Element) => {
          const { left, width } = element.getBoundingClientRect();
          return left + width / 2;
        };
        const notice = title.closest('[data-message]') as Element;
        return Math.abs(middle(notice) - middle(title.closest('main') as Element));
      });
      expect(offCenter).toBeLessThan(2);
    });
  });
}
