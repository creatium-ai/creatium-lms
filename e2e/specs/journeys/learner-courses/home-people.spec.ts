import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { atEverySize } from '../../../helpers/every-size';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { pickTheme } from '../../../helpers/learner-theme';
import { change } from '../../../helpers/learning';
import { expectTouchTarget } from '../../../helpers/targets';
import { LearnerPage } from '../../../pages/learner-page';

const active = (page: Page) => page.getByRole('region', { name: 'Active course' });

test.describe('the home, for each kind of learner', () => {
  test('one new course: its card leads to it', async ({ page, signInAs }) => {
    const learner = new LearnerPage(page);
    await signInAs('starting-learner');
    await learner.open('/learner');
    await expect(active(page)).toContainText('Not started');
    await expect(learner.button('Change course')).toHaveCount(0);
    await atEverySize(page, () => expect(learner.link('Start Lifting safely')).toBeVisible());
    await page.setViewportSize({ width: 360, height: 800 });
    await expectTouchTarget(learner.link('Start Lifting safely'), 'Start');
  });

  test('by keyboard: from the card to the course', async ({ page, signInAs }) => {
    const learner = new LearnerPage(page);
    await signInAs('starting-learner');
    await learner.open('/learner');
    const start = learner.link('Start Lifting safely');
    // Until the card takes the placeholder's place it cannot take the focus.
    await expect(start).toBeVisible();
    await learner.main.focus();
    await expect(async () => {
      await page.keyboard.press('Tab');
      await expect(start).toBeFocused({ timeout: 100 });
    }).toPass({ timeout: 5000 });
    await page.keyboard.press('Enter');
    await expect(learner.heading('Lifting safely')).toBeVisible();
    await expect(learner.main).toBeFocused();
  });

  test('every course finished: it says so, and the courses still open', async ({
    page,
    signInAs,
  }) => {
    const learner = new LearnerPage(page);
    await signInAs('finished-learner');
    await learner.open('/learner');
    await atEverySize(page, () =>
      expect(active(page)).toContainText('You have finished all your courses'),
    );
    await expect(active(page).getByRole('link', { name: /^Open / })).toBeVisible();
    await expect(learner.button('Change course')).toBeVisible();
  });

  test('no course at all: it says what will show here', async ({ page, signInAs }) => {
    const learner = new LearnerPage(page);
    await signInAs('new-learner');
    await learner.open('/learner');
    await atEverySize(page, () =>
      expect(learner.main.getByRole('heading', { name: 'No courses yet' })).toBeVisible(),
    );
    await expect(active(page)).toHaveCount(0);
  });

  test('a course made of modules fits at every size, with the list open too', async ({
    page,
    signInAs,
  }) => {
    const learner = new LearnerPage(page);
    await signInAs('modules-learner');
    await learner.open('/learner');
    await atEverySize(page, () => expect(learner.link('Continue Sales onboarding')).toBeVisible());
    await learner.button('Change course').click();
    await atEverySize(page, () =>
      expect(learner.link(/^Your first day Not started/)).toBeVisible(),
    );
  });

  test('on a phone a module nobody has started says so, and shows no number', async ({
    page,
    request,
    signInAs,
  }) => {
    await pickTheme(request, await signInAs('it-admin'), 'paper');
    await signInAs('modules-learner');
    await page.goto('/learner');
    const card = page
      .getByRole('main')
      .getByRole('listitem')
      .filter({
        has: page.getByRole('link', { name: 'Practice', exact: true }),
      });
    const words = card.getByText('Not started', { exact: true });
    const number = card.getByText('2', { exact: true });
    for (const width of [360, 390, 600]) {
      await page.setViewportSize({ width, height: 800 });
      await expect(number).toBeHidden();
      // Words for a screen reader alone are in the page too, but only 1 px wide.
      expect((await words.boundingBox())!.width).toBeGreaterThan(50);
      await expectNoHorizontalOverflow(page);
    }
    await page.setViewportSize({ width: 1024, height: 800 });
    await expect(words).toBeVisible();
    await expect(number).toBeVisible();
  });

  test('courses that do not load leave the home open, and can be tried again', async ({
    page,
    request,
    signInAs,
  }) => {
    const learner = new LearnerPage(page);
    const token = await signInAs('starting-learner');
    await change(request, token, { action: 'fail-lists', count: 1 });
    await learner.open('/learner');
    await expect(learner.heading('Home')).toBeAttached();
    await atEverySize(page, () =>
      expect(learner.main).toContainText('Your courses could not load.'),
    );
    await learner.button('Try again').click();
    await expect(learner.link('Start Lifting safely')).toBeVisible();
  });
});
