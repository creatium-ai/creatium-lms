import { type Locator, type Page } from '@playwright/test';
import { LEARNER_THEMES } from '@open-lms/contracts';
import { expect, test } from '../../../fixtures/learner';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { atEverySize } from '../../../helpers/every-size';
import { pickTheme } from '../../../helpers/learner-theme';
import { change } from '../../../helpers/learning';
import { noMockApi } from '../../../helpers/mock-api';
import { openRow } from '../../../helpers/open-row';
import { expectTouchTarget } from '../../../helpers/targets';

test.skip(noMockApi, 'signs in through the mock API');

const ADDRESS = /^http:\/\/localhost:\d+\/learner-api\/calendar\/[\w-]{43}\.ics$/;
const MINE = '**/learner-api/me/calendar-link';

const cardOf = (page: Page): Locator =>
  page.getByRole('region', { name: 'Due dates in your calendar' });
const button = (page: Page, name: string): Locator =>
  cardOf(page).getByRole('button', { name, exact: true });
const field = (page: Page): Locator => cardOf(page).getByRole('textbox');
const agree = (page: Page, name: string): Promise<void> =>
  page.getByRole('alertdialog').getByRole('button', { name }).click();

test('a link is made, copied, replaced and turned off', async ({
  page,
  context,
  request,
  signInAs,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await signInAs('learner');
  await page.goto('/settings');

  const first = await test.step('made and copied, with who can see it', async () => {
    await expect(cardOf(page).getByText(/^Anyone with the link can see/)).toBeVisible();
    await expectTouchTarget(button(page, 'Make a link'), 'Make a link');
    await button(page, 'Make a link').click();
    await expect(button(page, 'Copy link')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(button(page, 'Copied')).toBeVisible();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toMatch(ADDRESS);
    return copied;
  });
  await test.step('opens the calendar without a sign-in, kept by nobody', async () => {
    const file = await request.get(first);
    expect(file.status()).toBe(200);
    expect(file.headers()).toMatchObject({
      'content-type': 'text/calendar; charset=utf-8',
      'cache-control': 'private, no-store',
      'referrer-policy': 'no-referrer',
    });
    expect(await file.text()).toContain('BEGIN:VCALENDAR');
  });
  await test.step('is not shown again', async () => {
    await page.reload();
    await expect(cardOf(page).getByText(/^On since/)).toBeVisible();
    await expect(field(page)).toHaveCount(0);
    await expect(button(page, 'Copy link')).toHaveCount(0);
  });
  await test.step('is replaced after a question', async () => {
    await button(page, 'Make a new link').click();
    await expectNoA11yViolations(page);
    await agree(page, 'Make a new link');
    await expect(button(page, 'Copy link')).toBeFocused();
    expect(await field(page).inputValue()).not.toBe(first);
    expect((await request.get(first)).status()).toBe(404);
  });
  await test.step('is turned off after a question', async () => {
    const second = await field(page).inputValue();
    await button(page, 'Turn off').click();
    await agree(page, 'Turn off');
    await expect(cardOf(page).getByRole('status')).toHaveText('Calendar link turned off.');
    await expect(button(page, 'Make a link')).toBeFocused();
    expect((await request.get(second)).status()).toBe(404);
  });
});

test('a window that stayed open follows what another one did', async ({
  pageExpecting,
  context,
  signInAs,
}) => {
  await signInAs('learner');
  const page = await pageExpecting([/status of 412/, /^HTTP 412: /]);
  await page.goto('/settings');
  const other = await context.newPage();
  await other.goto('/settings');
  await button(other, 'Make a link').click();
  await expect(field(other)).toBeVisible();

  await test.step('does not end a link it does not know of', async () => {
    await button(page, 'Make a link').click();
    await expect(cardOf(page).getByText(/^A calendar link was made meanwhile/)).toBeVisible();
    await expect(button(page, 'Make a new link')).toBeVisible();
    await expect(field(page)).toHaveCount(0);
  });
  await test.step('takes away a link that was replaced', async () => {
    await button(page, 'Make a new link').click();
    await agree(page, 'Make a new link');
    await expect(field(page)).toBeVisible();
    await other.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(field(other)).toHaveCount(0);
  });
});

test('a link whose answer was lost can be replaced', async ({ pageExpecting, signInAs }) => {
  await signInAs('learner');
  const page = await pageExpecting([/net::ERR_FAILED/]);
  await page.goto('/settings');
  await page.route(MINE, async (route) => {
    if (route.request().method() !== 'POST') {
      return route.fallback();
    }
    await route.fetch();
    return route.abort();
  });
  await button(page, 'Make a link').click();
  await expect(cardOf(page).getByText(/^A link was made, but it did not reach/)).toBeVisible();
  await page.unroute(MINE);
  await button(page, 'Make a new link').click();
  await agree(page, 'Make a new link');
  await expect(field(page)).toHaveValue(ADDRESS);
});

test('a calendar that cannot be read leaves the rest of the page as it is', async ({
  page,
  request,
  signInAs,
}) => {
  test.slow();
  const token = await signInAs('learner');
  // More than one page asks for: a failed read is tried again.
  await change(request, token, { action: 'fail-calendar', count: 99 });
  await page.goto('/settings');
  await expect(page.getByRole('region', { name: 'Your apps' })).toBeVisible();
  const said = cardOf(page).getByRole('alert');
  await expect(said).toHaveText('Your calendar link could not be loaded.');
  await atEverySize(page, async () => {
    await expect(said).toBeVisible();
    await expectTouchTarget(button(page, 'Try again'), 'Try again');
  });

  await test.step('says so again while it still fails, and keeps the focus', async () => {
    await button(page, 'Try again').click();
    await expect(said).toHaveText('Your calendar link could not be loaded.');
    await expect(button(page, 'Try again')).toBeFocused();
  });
  await test.step('has the link once it can be read', async () => {
    await change(request, token, { action: 'fail-calendar', count: 0 });
    await page.keyboard.press('Enter');
    await expect(button(page, 'Make a link')).toBeFocused();
    await expect(said).toHaveText('');
  });
});

/** In the window as it stands, and not under the bar at the foot of a phone. */
async function expectInSight(part: Locator): Promise<void> {
  await expect(part).toBeInViewport({ ratio: 1 });
  const isOnTop = await part.evaluate((element) => {
    const { x, y, width, height } = element.getBoundingClientRect();
    return element.contains(document.elementFromPoint(x + width / 2, y + height / 2));
  });
  expect(isOnTop).toBe(true);
}

for (const look of LEARNER_THEMES) {
  test(`on a phone the new link is in sight without scrolling, in ${look}`, async ({
    page,
    request,
    signInAs,
  }) => {
    await pickTheme(request, await signInAs('it-admin'), look);
    await signInAs('learner');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/settings');
    await openRow(page, 'Calendar', look);
    await button(page, 'Make a link').click();
    await expect(button(page, 'Copy link')).toBeFocused();
    await expectInSight(cardOf(page).getByText(/shown only this once/));
    await expectInSight(field(page));
    await expectInSight(button(page, 'Copy link'));
  });

  test(`fits every window in ${look}, before, with and after a link`, async ({
    page,
    request,
    signInAs,
  }) => {
    test.slow();
    await pickTheme(request, await signInAs('it-admin'), look);
    await signInAs('learner');
    await page.goto('/settings');
    const inView = async (name: string): Promise<void> => {
      await openRow(page, 'Calendar', look);
      const width = page.viewportSize()?.width ?? 0;
      const box = await button(page, name).boundingBox();
      expect((box?.x ?? 0) + (box?.width ?? Infinity)).toBeLessThanOrEqual(width);
    };
    await atEverySize(page, () => inView('Make a link'));
    await openRow(page, 'Calendar', look);
    await button(page, 'Make a link').click();
    await expect(field(page)).toBeVisible();
    await atEverySize(page, () => inView('Copy link'));
    await page.reload();
    await atEverySize(page, () => inView('Turn off'));
  });
}
