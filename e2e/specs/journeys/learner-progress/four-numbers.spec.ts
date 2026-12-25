import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { atEverySize } from '../../../helpers/every-size';
import { pickTheme } from '../../../helpers/learner-theme';
import { noMockApi } from '../../../helpers/mock-api';

test.skip(noMockApi, 'signs in through the mock API');

const PHONE = 700;

/** How many of the numbers stand on each line, from the top. */
async function numbersOnEachLine(page: Page): Promise<number[]> {
  const tops = await page
    .getByRole('main')
    .locator('dl > div')
    .evaluateAll((all) =>
      all.filter((one) => one.checkVisibility()).map((one) => one.getBoundingClientRect().top),
    );
  return [...new Set(tops)].map((top) => tops.filter((one) => one === top).length);
}

for (const [who, onAPhone] of [
  ['learner', [2, 2]],
  // Nobody timed this one, so the time spent is left out.
  ['finished-learner', [3]],
] as const) {
  test(`the numbers of ${who} read as one set on a phone`, async ({ page, request, signInAs }) => {
    await pickTheme(request, await signInAs('it-admin'), 'paper');
    await signInAs(who);
    await page.goto('/analytics');
    // The numbers of the loading shape are counted too, and there are three of them on a phone.
    await expect(page.getByRole('heading', { name: 'Your progress' })).toBeVisible();
    await atEverySize(page, async () => {
      const isPhone = (page.viewportSize()?.width ?? 0) < PHONE;
      expect(await numbersOnEachLine(page)).toEqual(isPhone ? onAPhone : [4]);
    });
  });
}
