// Lessons that open in order: what a learner sees of a lesson whose turn has not come.
import { expect, test } from '../../../fixtures/learner';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { change, stored } from '../../../helpers/learning';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { pickTheme } from '../../../helpers/learner-theme';
import { expectTouchTarget } from '../../../helpers/targets';
import { itemId, MODULE_COURSES } from '../../../mock-api/module-courses';
import { LearnerModulesPage } from '../../../pages/learner-modules-page';

const ONBOARDING = MODULE_COURSES.onboarding;
const lesson = (place: number) => `/courses/${ONBOARDING}/items/${itemId('onboarding', place)}`;
const IN_ORDER = { action: 'in-order' as const, courseId: ONBOARDING };
const AFTER = 'Opens after Why price objections happen';
const SAVE_WITHIN = { timeout: 15_000 };

test.describe('a course whose lessons open in order', () => {
  test('a typed address says why, leads to the right lesson, and finishing opens the next', async ({
    page,
    request,
    signInAs,
  }) => {
    const learner = new LearnerModulesPage(page);
    const token = await signInAs('modules-learner');
    await change(request, token, IN_ORDER);
    await learner.open(lesson(3));

    await test.step('the locked lesson starts nothing', async () => {
      await expect(learner.main.getByText('This lesson is not open yet')).toBeVisible();
      await expect(learner.main).toContainText(AFTER);
      await learner.showItems();
      await expect(learner.inOutline('Our pricing page')).toHaveCount(0);
      expect((await stored(request, token, ONBOARDING)).calls.launch).toBe(0);
      await expectNoA11yViolations(page);
      await expectNoHorizontalOverflow(page);
      const go = learner.link('Go to Why price objections happen');
      await expectTouchTarget(go, 'Go to the lesson');
      await go.click();
    });

    await test.step('finishing it opens the next one, without a reload', async () => {
      await expect(learner.heading('Why price objections happen')).toBeVisible();
      await expect(learner.next).toHaveCount(0);
      await learner.button('Play video').click();
      await expect(learner.itemCompleted).toBeVisible(SAVE_WITHIN);
      await expect(learner.next).toHaveAccessibleName('Next lesson: Our pricing page');
      await learner.showItems();
      await expect(learner.inOutline('Our pricing page')).toBeVisible();
    });
  });

  for (const look of ['studio', 'paper', 'atlas'] as const) {
    test(`${look}: the course names what a lesson waits for, and it is no link`, async ({
      page,
      request,
      signInAs,
    }) => {
      const learner = new LearnerModulesPage(page);
      await pickTheme(request, await signInAs('it-admin'), look);
      const token = await signInAs('modules-learner');
      await change(request, token, IN_ORDER);
      await learner.openCourse(ONBOARDING);
      await expect(learner.heading('Sales onboarding')).toBeVisible();
      const module = learner.main.getByRole('button', { name: /The basics/ });
      if ((await module.count()) > 0 && (await module.getAttribute('aria-expanded')) === 'false') {
        await module.click();
      }
      await expect(learner.main).toContainText(AFTER);
      await expect(learner.main.getByRole('link', { name: /Our pricing page/ })).toHaveCount(0);
      await expectNoA11yViolations(page);
      await expectNoHorizontalOverflow(page);
    });
  }
});
