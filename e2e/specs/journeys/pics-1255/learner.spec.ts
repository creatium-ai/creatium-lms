import { expect, test } from '../../../fixtures/learner';
import { pickTheme } from '../../../helpers/learner-theme';
import { change } from '../../../helpers/learning';
import { noMockApi } from '../../../helpers/mock-api';
import { itemId, MODULE_COURSES } from '../../../mock-api/module-courses';
import { LearnerModulesPage } from '../../../pages/learner-modules-page';
import { takePicture } from './take-picture';

/** Every look that learners can have: the name in the file, and the theme. */
const LOOKS = [
  { look: 'paper', theme: 'paper' },
  { look: 'room', theme: 'studio' },
  { look: 'atlas', theme: 'atlas' },
] as const;
const COURSE = MODULE_COURSES.onboarding;
const lesson = (place: number) => itemId('onboarding', place);

test.skip(noMockApi, 'signs in through the mock API');

for (const { look, theme } of LOOKS) {
  test(`pictures of closed lessons in ${look}`, async ({ page, request, signInAs }) => {
    await pickTheme(request, await signInAs('it-admin'), theme);
    const token = await signInAs('modules-learner');
    const learner = new LearnerModulesPage(page);
    const waits = (place: number, waitsFor: { id: string; percent?: number }) =>
      change(request, token, {
        action: 'waits-for',
        courseId: COURSE,
        itemId: lesson(place),
        waitsFor,
      });
    await waits(5, { id: lesson(4) });
    await waits(6, { id: lesson(4), percent: 80 });

    await page.goto(`/courses/${COURSE}`);
    const row = learner.main.getByText(/Opens after/).first();
    // In Room every lesson is in sight. Elsewhere each module starts closed.
    if (look !== 'room') {
      await learner.openModule('Practice');
      await learner.openModule('Before you go');
    }
    await expect(row).toBeVisible();
    await takePicture(page, `conditions-7-course-${look}`, row);

    await page.goto(`/courses/${COURSE}/items/${lesson(5)}`);
    await expect(learner.main.getByText(/not open yet\s*Opens after/)).toBeVisible();
    await takePicture(page, `conditions-8-closed-lesson-${look}`);

    await page.goto(`/courses/${COURSE}/items/${lesson(6)}`);
    await expect(
      learner.main.getByText(/not open yet\s*Opens when you score at least 80% in/),
    ).toBeVisible();
    await takePicture(page, `conditions-9-closed-by-score-${look}`);
  });
}
