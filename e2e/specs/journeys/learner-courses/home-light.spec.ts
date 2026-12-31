import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { atEverySize } from '../../../helpers/every-size';
import { pickTheme } from '../../../helpers/learner-theme';
import { noMockApi } from '../../../helpers/mock-api';
import { busyCourseId } from '../../../mock-api/courses';
import { MODULE_COURSES } from '../../../mock-api/module-courses';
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

// The name stands in the middle of the window, or at its lower end beside the modules.
for (const [person, course, many] of [
  ['sample-learner', MODULE_COURSES.single, 'four'],
  ['sample-learner', MODULE_COURSES.onboarding, 'four, with modules'],
  ['busy-learner', busyCourseId(1), 'more than ten'],
] as const) {
  test(`the list of ${many} courses stays inside the window`, async ({ page, signInAs }) => {
    const learner = new LearnerPage(page);
    await signInAs(person);
    await learner.open(`/learner?course=${course}`);
    const change = learner.main.getByRole('button', { name: 'Change course' });
    const heading = learner.main.getByRole('heading', { name: 'Change course' });
    for (const [width, height] of [
      [1280, 720],
      [1440, 900],
      [768, 1024],
      [1024, 600],
    ] as const) {
      await page.setViewportSize({ width, height });
      await expect(async () => {
        if (!(await heading.isVisible())) {
          await change.click();
        }
        await expect(heading).toBeVisible({ timeout: 500 });
      }).toPass({ timeout: 10_000 });
      const list = (await heading.locator('..').boundingBox())!;
      const size = `${width} x ${height}`;
      expect(list.y, size).toBeGreaterThanOrEqual(0);
      expect(list.y + list.height, size).toBeLessThanOrEqual(height);
      await heading.locator('..').getByRole('link').last().scrollIntoViewIfNeeded();
      expect(await page.evaluate(() => window.scrollY), size).toBe(0);
      await page.keyboard.press('Escape');
      await expect(heading).toBeHidden();
    }
  });
}

test('the card of a course without modules fills the screen', async ({ page, signInAs }) => {
  const learner = new LearnerPage(page);
  await signInAs('starting-learner');
  await learner.open('/learner');
  const active = learner.main.getByRole('region', { name: 'Active course' });
  await expectEvenRoom(page, active);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(async () => {
    const menu = (await page.getByRole('navigation').first().boundingBox())!;
    const card = (await active.boundingBox())!;
    const room = menu.y - card.y - card.height;
    expect(room).toBeGreaterThanOrEqual(8);
    expect(room).toBeLessThanOrEqual(24);
  }).toPass({ timeout: 5000 });
  await atEverySize(page, () => expect(active).toBeVisible());
});

test('a course without modules leaves the skills their place on a phone', async ({
  page,
  signInAs,
}) => {
  const learner = new LearnerPage(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await signInAs('learner');
  await learner.open('/learner');
  await expect(learner.main.getByRole('heading', { name: 'Your skills' })).toBeInViewport();
});

// The second has a name that takes several lines.
for (const course of [MODULE_COURSES.single, MODULE_COURSES.biggest]) {
  test(`the arrow keeps its distance from the name of ${course}`, async ({ page, signInAs }) => {
    const learner = new LearnerPage(page);
    await signInAs('modules-learner');
    await learner.open(`/learner?course=${course}`);
    const active = learner.main.getByRole('region', { name: 'Active course' });
    await atEverySize(page, async () => {
      const name = (await active.getByRole('heading', { level: 2 }).boundingBox())!;
      const arrow = (await active.getByRole('button', { name: 'Change course' }).boundingBox())!;
      expect(arrow.x - name.x - name.width).toBeGreaterThanOrEqual(7.5);
    });
  });
}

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
