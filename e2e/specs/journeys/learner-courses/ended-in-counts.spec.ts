import type { Locator } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { pickTheme } from '../../../helpers/learner-theme';
import { change } from '../../../helpers/learning';
import { noMockApi } from '../../../helpers/mock-api';
import { MODULE_COURSES } from '../../../mock-api/module-courses';
import { LearnerPage } from '../../../pages/learner-page';

const PASSED = '2026-01-14T23:59:59.000Z';
const ENDED = 'Your access ended on Jan 14, 2026';

test.skip(noMockApi, 'signs in through the mock API');

test('a course that closed unfinished is not in progress: not in a figure, nor in a filter', async ({
  page,
  request,
  signInAs,
  isMobile,
}) => {
  const learner = new LearnerPage(page);
  await pickTheme(request, await signInAs('it-admin'), 'atlas');
  const token = await signInAs('modules-learner');
  const cards = page.getByRole('list', { name: 'Your courses' }).getByRole('listitem');
  const figure = (name: string): Locator =>
    learner.main.getByRole('term').filter({ hasText: name }).locator('xpath=following-sibling::dd');

  // On a phone the home shows all courses; the choices are on Courses.
  const narrow = async (count: number): Promise<void> => {
    if (!isMobile) {
      await learner.button('In progress').click();
      await expect(cards).toHaveCount(count);
    }
  };

  await learner.open('/learner');
  await narrow(3);
  await expect(figure('In progress')).toHaveText('3');

  const courseId = MODULE_COURSES.onboarding;
  await change(request, token, { action: 'set-end', courseId, endsAt: PASSED });
  await learner.open('/learner');
  await narrow(2);
  await expect(figure('In progress')).toHaveText('2');

  await learner.open('/courses');
  await expect(learner.main).toContainText(ENDED);
  await learner.button('In progress').click();
  await expect(learner.main).not.toContainText(ENDED);
  await expect(learner.link('Sales onboarding')).toHaveCount(0);

  await learner.open('/analytics');
  await expect(figure(isMobile ? 'Started' : 'In progress')).toHaveText('2');
});
