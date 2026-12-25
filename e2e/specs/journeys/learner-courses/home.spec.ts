import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { change } from '../../../helpers/learning';
import { expectTouchTarget } from '../../../helpers/targets';
import { LearnerPage } from '../../../pages/learner-page';

const modulesOf = (page: Page): Locator =>
  page.getByRole('list', { name: 'Modules' }).getByRole('listitem');
const activeCourse = (page: Page): Locator => page.getByRole('region', { name: 'Active course' });
const rowsOf = (cards: Locator): Promise<number> =>
  cards.evaluateAll((all) => new Set(all.map((card) => card.getBoundingClientRect().top)).size);

/** Opens the list beside the name of the course, and the course with this name in it. */
async function changeTo(page: Page, title: string | RegExp): Promise<void> {
  await page.getByRole('button', { name: 'Change course' }).click();
  await activeCourse(page).getByRole('link', { name: title }).click();
}

test.describe('the course on the home', () => {
  test('goes on with the next lesson of the current module', async ({ page, signInAs }) => {
    const learner = new LearnerPage(page);
    await signInAs('modules-learner');
    await learner.open('/learner');
    await expect(activeCourse(page)).toContainText('16% done');
    await expect(modulesOf(page)).toHaveCount(3);
    await learner.link('Continue Sales onboarding').click();
    await expect(learner.heading('Why price objections happen')).toBeVisible();
  });

  test('changes to another course, which stays through a reload', async ({ page, signInAs }) => {
    const learner = new LearnerPage(page);
    await signInAs('modules-learner');
    await learner.open('/learner');
    await changeTo(page, /^Everything about/);
    await expect(page).toHaveURL(/\/learner\?course=/);
    const title = activeCourse(page).getByRole('heading', { level: 2, name: /^Everything about/ });
    await expect(title).toBeFocused();
    await page.reload();
    await expect(title).toBeVisible();
  });

  test('keeps two rows of two at every width, and turns to the modules that do not fit', async ({
    page,
    signInAs,
  }) => {
    await signInAs('modules-learner');
    await new LearnerPage(page).open('/learner');
    await changeTo(page, /^Everything about/);
    await expect(modulesOf(page)).toHaveCount(4);
    for (const [width, height] of [
      [1366, 768],
      [1920, 1080],
      [900, 1000],
      [360, 800],
    ] as const) {
      await page.setViewportSize({ width, height });
      await expect.poll(() => rowsOf(modulesOf(page)), { message: `${width} px` }).toBe(2);
    }
    const next = page.getByRole('button', { name: 'Next', exact: true });
    await expectTouchTarget(next, 'Next');
    while ((await next.getAttribute('aria-disabled')) === 'false') {
      await next.click();
    }
    await expect(page.getByRole('status').filter({ hasText: '3 of 3' })).toBeVisible();
    await expect(next).toBeFocused();
  });

  test('Upskill opens what is in the course by type, and Start opens the item', async ({
    page,
    signInAs,
  }) => {
    const learner = new LearnerPage(page);
    await signInAs('modules-learner');
    await learner.open('/learner');
    await learner.link('Upskill in Sales onboarding').click();
    await expect(learner.heading('Sales onboarding')).toBeVisible();
    await page.getByRole('button', { name: 'Coaches' }).click();
    await expect(page.getByText('No coaches here yet.')).toBeVisible();
    await page.getByRole('button', { name: 'Courses' }).click();
    await page.getByRole('link', { name: 'Start Why price objections happen' }).click();
    await expect(learner.heading('Why price objections happen')).toBeVisible();
  });

  test('stays when only its modules do not load, and they can be tried again', async ({
    page,
    request,
    signInAs,
  }) => {
    const learner = new LearnerPage(page);
    const token = await signInAs('modules-learner');
    await change(request, token, { action: 'fail-outlines', count: 1 });
    await learner.open('/learner');
    await expect(learner.main).toContainText('The modules could not load.');
    await learner.button('Try again').click();
    await expect(modulesOf(page)).toHaveCount(3);
  });
});
