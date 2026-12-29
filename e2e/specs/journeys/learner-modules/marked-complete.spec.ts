import { LEARNER_THEMES } from '@open-lms/contracts';
import { expect, test } from '../../../fixtures/learner';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { change } from '../../../helpers/learning';
import { pickTheme } from '../../../helpers/learner-theme';
import { MODULE_COURSES } from '../../../mock-api/module-courses';
import { LearnerModulesPage } from '../../../pages/learner-modules-page';

const COURSE = 'Sales onboarding';
const ENDED = 'Your access ended on 14 Jan 2026';

// There, the time kept for the mark is on December 10.
test.use({ timezoneId: 'America/New_York' });

for (const theme of LEARNER_THEMES) {
  test(`a course marked as completed is finished for its learner: ${theme}`, async ({
    page,
    request,
    signInAs,
  }) => {
    await pickTheme(request, await signInAs('admin'), theme);
    const learner = new LearnerModulesPage(page);
    const token = await signInAs('modules-learner');
    await change(request, token, { action: 'mark-complete', courseId: MODULE_COURSES.onboarding });

    await learner.open();
    await learner.showFinished();
    await expect(learner.row(COURSE)).toBeVisible();
    await expect(learner.row(COURSE)).not.toContainText(/new lesson/);
    await expect(learner.row(COURSE)).toContainText(/11 Dec|Dec 11/);
    await expectNoA11yViolations(page);

    await learner.openCourse(MODULE_COURSES.onboarding);
    await expect(learner.heading(COURSE)).toBeVisible();
    await expect(learner.main).not.toContainText(/new lesson|added since/);
    await expectNoA11yViolations(page);
  });

  test(`a marked course whose access ended is still completed: ${theme}`, async ({
    page,
    request,
    signInAs,
  }) => {
    await pickTheme(request, await signInAs('admin'), theme);
    const learner = new LearnerModulesPage(page);
    const token = await signInAs('modules-learner');
    const courseId = MODULE_COURSES.onboarding;
    await change(request, token, { action: 'mark-complete', courseId });
    await change(request, token, {
      action: 'set-end',
      courseId,
      endsAt: '2026-01-14T23:59:59.000Z',
    });

    await learner.open();
    await learner.showFinished();
    await expect(learner.row(COURSE)).toContainText(/11 Dec|Dec 11/);
    await expectNoA11yViolations(page);

    await learner.openCourse(courseId);
    await expect(learner.main).toContainText(/Completed.*(11 Dec|Dec 11)/);
    await expect(learner.main).toContainText(ENDED);
    await expect(learner.main).not.toContainText(/Opens after|added since|Overdue|Not started/);
    await expect(learner.main.locator(`a[href*="${courseId}/items/"]`)).toHaveCount(0);
    await expect(learner.main.getByRole('link', { name: /^(Start|Continue)/ })).toHaveCount(0);
    await expectNoA11yViolations(page);
  });
}
