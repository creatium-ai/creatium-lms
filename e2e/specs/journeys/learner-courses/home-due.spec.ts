import type { APIRequestContext, Locator, Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { pickTheme } from '../../../helpers/learner-theme';
import { change } from '../../../helpers/learning';
import { noMockApi } from '../../../helpers/mock-api';
import { MODULE_COURSES } from '../../../mock-api/module-courses';

test.skip(noMockApi, 'signs in through the mock API');

const DAY = 86_400_000;

async function openLate(page: Page, request: APIRequestContext, learner: string) {
  await change(request, learner, {
    action: 'set-due',
    courseId: MODULE_COURSES.onboarding,
    dueAt: new Date(Date.now() - 5 * DAY).toISOString(),
  });
  await page.goto('/learner');
  const late = page.getByRole('region', { name: 'Due soon or late' });
  await expect(late).toContainText('5 days late');
  return late;
}

/** Where a block starts and ends, and the same of what is shown right above it. */
const edges = (block: Locator) =>
  block.evaluate((element) => {
    let above = element.previousElementSibling;
    // Skips words only for a screen reader, and looks inside a group that has no box of its own.
    while (above && above.getBoundingClientRect().width < 2) {
      const isGroup = getComputedStyle(above).display === 'contents';
      above = isGroup ? above.lastElementChild : above.previousElementSibling;
    }
    return [element, above].map((one) => {
      const box = one?.getBoundingClientRect();
      return [Math.round(box?.left ?? 0), Math.round(box?.right ?? 0)];
    });
  });

for (const look of ['atlas', 'paper'] as const) {
  test(`what is late stands in line with the cards above it in ${look}`, async ({
    page,
    request,
    signInAs,
    isMobile,
  }) => {
    await pickTheme(request, await signInAs('it-admin'), look);
    const late = await openLate(page, request, await signInAs('modules-learner'));
    for (const width of isMobile ? [390] : [1440, 1024, 768]) {
      await test.step(`${width} wide`, async () => {
        await page.setViewportSize({ width, height: 900 });
        const [block, above] = await edges(late);
        // A phone gives the cards in Atlas 4 pixels more on each side.
        expect(Math.abs(block![0]! - above![0]!)).toBeLessThanOrEqual(isMobile ? 4 : 0);
        expect(Math.abs(block![1]! - above![1]!)).toBeLessThanOrEqual(isMobile ? 4 : 0);
        await expectNoHorizontalOverflow(page);
      });
    }
  });
}

test('what is late stays under the middle of the panel in Room', async ({
  page,
  request,
  signInAs,
}) => {
  await pickTheme(request, await signInAs('it-admin'), 'studio');
  const late = await openLate(page, request, await signInAs('modules-learner'));
  const [block, above] = await edges(late);
  const middle = (one: number[]) => (one[0]! + one[1]!) / 2;
  expect(Math.abs(middle(block!) - middle(above!))).toBeLessThanOrEqual(1);
  await expectNoHorizontalOverflow(page);
});
