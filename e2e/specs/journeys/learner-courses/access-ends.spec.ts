import type { Locator } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { pickTheme } from '../../../helpers/learner-theme';
import { change } from '../../../helpers/learning';
import { COURSE_IDS } from '../../../mock-api/courses';
import { itemId, MODULE_COURSES } from '../../../mock-api/module-courses';
import { LearnerPage } from '../../../pages/learner-page';

const AHEAD = '2099-01-14T23:59:59.000Z';
const PASSED = '2026-01-14T23:59:59.000Z';
const OPEN_UNTIL = 'Open until Jan 14, 2099';
const ENDED = 'Your access ended on Jan 14, 2026';
const THEMES = ['paper', 'atlas', 'studio'] as const;

/** On a phone the line stops before the course's picture, or in Atlas starts below it. */
async function expectClearOfPicture(main: Locator, theme: string, width: number): Promise<void> {
  // The page takes its phone shape a moment after the window is narrow.
  await expect(async () => {
    const line = await main.locator('[data-access]').first().boundingBox();
    const picture = await main.locator('[data-cover]').first().boundingBox();
    const [end, start] =
      theme === 'atlas'
        ? [picture!.y + picture!.height, line!.y]
        : [line!.x + line!.width, picture!.x];
    expect(end, `the line at ${width}`).toBeLessThanOrEqual(start);
  }).toPass({ timeout: 5000 });
}

for (const theme of THEMES) {
  test(`${theme}: a course says until when it is open, and afterwards opens nothing`, async ({
    page,
    request,
    signInAs,
  }) => {
    const learner = new LearnerPage(page);
    await pickTheme(request, await signInAs('admin'), theme);
    const token = await signInAs('modules-learner');
    const courseId = MODULE_COURSES.onboarding;
    const lessons = learner.main.locator(`a[href*="${courseId}/items/"]`);
    const set = (endsAt: string) => change(request, token, { action: 'set-end', courseId, endsAt });

    await set(AHEAD);
    await learner.openCourse(courseId);
    await expect(learner.main).toContainText(OPEN_UNTIL);
    await expect(lessons.first()).toBeVisible();

    await set(PASSED);
    await learner.openCourse(courseId);
    await expect(learner.main).toContainText(ENDED);
    await expect(learner.main).not.toContainText('Overdue');
    await expect(lessons).toHaveCount(0);
    await expectNoA11yViolations(page);
    if (theme !== 'studio') {
      for (const width of [320, 360, 390]) {
        await page.setViewportSize({ width, height: 780 });
        await expectClearOfPicture(learner.main, theme, width);
      }
    }
    if (theme === 'studio') {
      // On the smallest phones a finished lesson keeps its name where the others have theirs.
      await page.setViewportSize({ width: 360, height: 780 });
      const names = learner.main.getByRole('listitem').getByText(/^(Welcome|Pricing game)$/);
      const [done, other] = await names.all();
      expect((await done!.boundingBox())!.x).toBe((await other!.boundingBox())!.x);
    }

    // A lesson of it says so once too, wherever the look puts what stands under a title.
    await page.goto(`/courses/${courseId}/items/${itemId('onboarding', 3)}`);
    await expect(learner.main.getByText(ENDED)).toHaveCount(1);
    await expectNoA11yViolations(page);

    await page.goto('/courses');
    await expect(learner.main).toContainText(ENDED);
    await expectNoA11yViolations(page);
  });
}

const REFUSED = [
  new RegExp(`^HTTP 403: [^?]+/learner-api/me/courses/${COURSE_IDS.conduct}`),
  /^console error: Failed to load resource: .* status of 403 /,
];

test('someone on a course when access ends is told that it has closed', async ({
  context,
  pageExpecting,
  request,
  signInAs,
}) => {
  const page = await pageExpecting(REFUSED);
  const learner = new LearnerPage(page);
  const token = await signInAs('learner');
  const courseId = COURSE_IDS.conduct;
  await learner.openCourse(courseId);
  await change(request, token, { action: 'set-end', courseId, endsAt: PASSED });
  const [tab] = await Promise.all([
    context.waitForEvent('page'),
    learner.button(/^Open the page/).click(),
  ]);
  const { main } = new LearnerPage(tab);
  await expect(main).toContainText(ENDED);
  await expect(main).not.toContainText('could not be opened');
});
