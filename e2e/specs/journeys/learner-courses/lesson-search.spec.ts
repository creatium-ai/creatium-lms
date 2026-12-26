import { expect, test } from '../../../fixtures/learner';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { atEverySize } from '../../../helpers/every-size';
import { pickTheme } from '../../../helpers/learner-theme';
import { noMockApi } from '../../../helpers/mock-api';
import { LearnerPage } from '../../../pages/learner-page';

test.skip(noMockApi, 'signs in through the mock API');

for (const theme of ['atlas', 'paper'] as const) {
  test(`${theme}: finds a word in a written lesson, and opens it`, async ({
    page,
    request,
    signInAs,
  }) => {
    await pickTheme(request, await signInAs('it-admin'), theme);
    await signInAs('modules-learner');
    const learner = new LearnerPage(page);
    await learner.open();
    const lessons = learner.main.getByRole('region', { name: 'In lessons' });
    await learner.main.getByRole('searchbox').fill('discount');
    await expect(lessons.getByRole('listitem')).toHaveCount(1);
    await expect(lessons.locator('mark')).toHaveText('discount');
    await expect(learner.main.getByText('No course or lesson found.')).toHaveCount(0);
    await atEverySize(page, async () => {
      await expect(lessons.getByRole('link')).toBeVisible();
      const course = lessons.getByText('Sales onboarding', { exact: true });
      await expect(course).toBeVisible();
      await expect(course).toHaveCSS('clip-path', 'none');
    });
    await expectNoA11yViolations(page);
    await lessons.getByRole('link', { name: 'Our pricing page' }).press('Enter');
    await expect(page).toHaveURL(/\/courses\/[^/]+\/items\/[^/]+$/);
  });
}
