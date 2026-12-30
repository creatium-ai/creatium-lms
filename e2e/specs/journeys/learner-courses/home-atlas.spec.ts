import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { atEverySize } from '../../../helpers/every-size';
import { pickTheme } from '../../../helpers/learner-theme';
import { change } from '../../../helpers/learning';
import { noMockApi } from '../../../helpers/mock-api';
import { expectTouchTarget } from '../../../helpers/targets';
import { LearnerPage } from '../../../pages/learner-page';

const cardsOf = (page: Page): Locator =>
  page.getByRole('list', { name: 'Your courses' }).getByRole('listitem');
const activeCourse = (page: Page): Locator => page.getByRole('region', { name: 'Active course' });
const rowsOf = (cards: Locator): Promise<number> =>
  cards.evaluateAll((all) => new Set(all.map((card) => card.getBoundingClientRect().top)).size);

test.skip(noMockApi, 'signs in through the mock API');

test.describe('the home in Atlas', () => {
  test.beforeEach(async ({ request, signInAs }) => {
    await pickTheme(request, await signInAs('it-admin'), 'atlas');
  });

  test('goes on with the next lesson of the course', async ({ page, signInAs }) => {
    const learner = new LearnerPage(page);
    await signInAs('modules-learner');
    await learner.open('/learner');
    await expect(activeCourse(page)).toContainText('1 of 6 lessons');
    await expect(activeCourse(page)).toContainText('16%');
    await learner.link('Continue Sales onboarding').click();
    await expect(learner.heading('Why price objections happen')).toBeVisible();
  });

  test('narrows the courses to one state, and opens one', async ({ page, signInAs, isMobile }) => {
    test.skip(isMobile, 'a phone has these choices on Courses only');
    const learner = new LearnerPage(page);
    await signInAs('modules-learner');
    await learner.open('/learner');
    await expect(cardsOf(page)).toHaveCount(4);
    const begun = learner.button('In progress');
    await expectTouchTarget(begun, 'In progress');
    await begun.click();
    // The one not started is gone. The finished one has a new lesson, so it is in progress again.
    await expect(cardsOf(page)).toHaveCount(3);
    const figure = (name: string): Locator =>
      learner.main
        .getByRole('term')
        .filter({ hasText: name })
        .locator('xpath=following-sibling::dd');
    await expect(figure('In progress')).toHaveText('3');
    await expect(figure('Completed')).toHaveText('0');
    await cardsOf(page).getByRole('link', { name: 'Data privacy basics' }).click();
    await expect(learner.heading('Data privacy basics')).toBeVisible();
  });

  test('has four cards beside each other, and two where there is less room', async ({
    page,
    signInAs,
  }) => {
    await signInAs('modules-learner');
    await new LearnerPage(page).open('/learner');
    await expect(cardsOf(page)).toHaveCount(4);
    for (const [width, height, rows] of [
      [1440, 900, 1],
      [768, 1024, 2],
      [390, 844, 2],
      [320, 640, 2],
    ] as const) {
      await page.setViewportSize({ width, height });
      await expect.poll(() => rowsOf(cardsOf(page)), { message: `${width} px` }).toBe(rows);
    }
  });

  test('stays when only the lessons do not load, and leads to the course', async ({
    page,
    request,
    signInAs,
  }) => {
    const learner = new LearnerPage(page);
    const token = await signInAs('modules-learner');
    await change(request, token, { action: 'fail-outlines', count: 1 });
    await learner.open('/learner');
    await learner.link('Continue Sales onboarding').click();
    await expect(learner.heading('Sales onboarding')).toBeVisible();
  });

  test('fits at every size, with a course begun and with none', async ({ page, signInAs }) => {
    const learner = new LearnerPage(page);
    await signInAs('modules-learner');
    await learner.open('/learner');
    await atEverySize(page, () => expect(learner.link('Continue Sales onboarding')).toBeVisible());
    await signInAs('new-learner');
    await learner.open('/learner');
    await atEverySize(page, () =>
      expect(learner.main).toContainText('You don’t have any courses yet.'),
    );
  });

  test('says so when every course is finished, and still opens it', async ({ page, signInAs }) => {
    const learner = new LearnerPage(page);
    await signInAs('finished-learner');
    await learner.open('/learner');
    await expect(activeCourse(page)).toContainText('You have finished all your courses');
    await expect(activeCourse(page).getByRole('link', { name: /^Open / })).toBeVisible();
  });
});
