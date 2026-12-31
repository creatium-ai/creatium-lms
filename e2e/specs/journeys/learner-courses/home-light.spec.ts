import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { atEverySize } from '../../../helpers/every-size';
import { pickTheme } from '../../../helpers/learner-theme';
import { noMockApi } from '../../../helpers/mock-api';
import { LearnerPage } from '../../../pages/learner-page';

test.skip(noMockApi, 'signs in through the mock API');

test.beforeEach(async ({ request, signInAs }) => {
  await pickTheme(request, await signInAs('it-admin'), 'paper');
});

/** The cards end as far above the bottom of the window as they start below the menu. */
async function expectEvenRoom(page: Page, cards: Locator): Promise<void> {
  for (const size of [
    { width: 1280, height: 800 },
    { width: 1920, height: 1080 },
  ]) {
    await page.setViewportSize(size);
    await expect(async () => {
      const menu = await page.getByRole('navigation').first().boundingBox();
      const box = await cards.boundingBox();
      const above = box!.y - (menu!.y + menu!.height);
      const below = size.height - (box!.y + box!.height);
      expect(Math.abs(above - below)).toBeLessThanOrEqual(4);
    }).toPass({ timeout: 5000 });
  }
}

test('the light home shows one course, and opens another from its arrow', async ({
  page,
  signInAs,
}) => {
  const learner = new LearnerPage(page);
  await signInAs('modules-learner');
  await learner.open('/learner');
  const active = learner.main.getByRole('region', { name: 'Active course' });
  await expect(active).toContainText('Sales onboarding');
  await expect(learner.main.getByText('Your other courses')).toHaveCount(0);
  await expect(learner.main.getByText('Data privacy basics')).toHaveCount(0);
  await expectEvenRoom(page, active);
  await active.getByRole('button', { name: 'Change course' }).click();
  await active.getByRole('link', { name: /^Data privacy basics/ }).click();
  await expect(active).toContainText('Data privacy basics');
});

test('the light home says once that no course is assigned, at every size', async ({
  page,
  signInAs,
}) => {
  const learner = new LearnerPage(page);
  await signInAs('new-learner');
  await learner.open('/learner');
  const empty = learner.main.getByRole('heading', { name: 'No courses yet' });
  await atEverySize(page, () => expect(empty).toBeVisible());
  await expect(empty).toHaveCount(1);
  await expect(
    learner.main.getByText('Your courses show up here once they are assigned to you.'),
  ).toBeVisible();
  await expectNoA11yViolations(page);
  await expectEvenRoom(page, learner.main.locator('section').filter({ hasText: 'No courses yet' }));
});
