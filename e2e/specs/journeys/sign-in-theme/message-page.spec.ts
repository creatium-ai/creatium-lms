import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';

const ROUNDING = 1;

test.skip(noMockApi, 'signs in through the mock API');
test.setTimeout(120_000);

/** How far the message is from the middle of the page, across and down, in px. */
const offMiddle = (page: Page) =>
  page.getByRole('main').evaluate((main) => {
    const card = main.querySelector('h1')?.parentElement ?? main;
    const [outer, inner] = [main, card].map((part) => part.getBoundingClientRect());
    return {
      across: Math.abs(outer!.left + outer!.right - inner!.left - inner!.right) / 2,
      down: Math.abs(outer!.top + outer!.bottom - inner!.top - inner!.bottom) / 2,
      isWhole: outer!.height >= window.innerHeight,
    };
  });

/** In the middle of a page that fills the window, on the sketch, at every size. */
const expectOnGround = (page: Page, heading: RegExp) =>
  atEverySize(page, async () => {
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
    const { across, down, isWhole } = await offMiddle(page);
    expect(across).toBeLessThanOrEqual(ROUNDING);
    expect(down).toBeLessThanOrEqual(ROUNDING);
    expect(isWhole).toBe(true);
    await expect(page.getByRole('main')).toHaveCSS('background-image', /maker-ground/);
  });

test('a sign-in that did not finish says so in the middle of the sketch', async ({ page }) => {
  await page.goto('/auth/problem?reason=failed');
  await expectOnGround(page, /./);
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
});

test('an address nobody has says so on the same sketch', async ({ pageExpecting }) => {
  const page = await pageExpecting([/404/]);
  await page.goto('/no-such-school');
  await expectOnGround(page, /This page does not exist/);
});

test('so does the admin area for who may not see it', async ({ page, signInAs }) => {
  await signInAs('forbidden');
  await page.goto('/admin');
  await expectOnGround(page, /You do not have admin access/);
});
