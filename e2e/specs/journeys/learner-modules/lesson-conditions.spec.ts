// A lesson that waits for another one stays in its place and says what opens it.
import { expect, test } from '../../../fixtures/learner';
import { change } from '../../../helpers/learning';
import { noMockApi } from '../../../helpers/mock-api';
import { itemId, MODULE_COURSES } from '../../../mock-api/module-courses';
import { LearnerModulesPage } from '../../../pages/learner-modules-page';

const COURSE = MODULE_COURSES.onboarding;
const lesson = (place: number) => itemId('onboarding', place);

test.skip(noMockApi, 'signs in through the mock API');

test('a learner reads what opens a closed lesson', async ({ page, request, signInAs }) => {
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

  await test.step('one lesson to finish first', async () => {
    await page.goto(`/courses/${COURSE}/items/${lesson(5)}`);
    await expect(learner.main.getByText(/not open yet\s*Opens after/)).toBeVisible();
    await expect(learner.button(/^Open the page/)).toHaveCount(0);
  });

  await test.step('a lesson for other people', async () => {
    const courseId = COURSE;
    await change(request, token, { action: 'for-others', courseId, itemId: lesson(3) });
    await page.goto(`/courses/${courseId}/items/${lesson(3)}`);
    await expect(
      learner.main.getByText(/This lesson is closed\s*Opens for some people/),
    ).toBeVisible();
    await expect(learner.button(/^Open the page/)).toHaveCount(0);
  });

  await test.step('a score to reach first', async () => {
    await page.goto(`/courses/${COURSE}/items/${lesson(6)}`);
    await expect(
      learner.main.getByText(/not open yet\s*Opens when you score at least 80% in/),
    ).toBeVisible();
  });
});
