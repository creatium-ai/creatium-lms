import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { change } from '../../../helpers/learning';
import { expectTouchTarget } from '../../../helpers/targets';
import { LearnerPage } from '../../../pages/learner-page';

const cardsOf = (page: Page): Locator =>
  page.getByRole('list', { name: 'Your courses' }).getByRole('listitem');
const activeCourse = (page: Page): Locator => page.getByRole('region', { name: 'Active course' });
const rowsOf = (cards: Locator): Promise<number> =>
  cards.evaluateAll((all) => new Set(all.map((card) => card.getBoundingClientRect().top)).size);

test.describe('the board on the home', () => {
  test('goes on with the next lesson of the course', async ({ page, signInAs }) => {
    const learner = new LearnerPage(page);
    await signInAs('modules-learner');
    await learner.open('/learner');
    await expect(activeCourse(page)).toContainText('1 of 6 lessons');
    await expect(activeCourse(page)).toContainText('16%');
    await learner.link('Continue Sales onboarding').click();
    await expect(learner.heading('Why price objections happen')).toBeVisible();
  });

  test('narrows the courses to one state, and opens one', async ({ page, signInAs }) => {
    const learner = new LearnerPage(page);
    await signInAs('modules-learner');
    await learner.open('/learner');
    await expect(cardsOf(page)).toHaveCount(4);
    const completed = learner.button('Completed');
    await expectTouchTarget(completed, 'Completed');
    await completed.click();
    await expect(cardsOf(page)).toHaveCount(1);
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
});
