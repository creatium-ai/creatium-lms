import type { APIRequestContext, Locator, Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { pickTheme } from '../../../helpers/learner-theme';
import { noMockApi } from '../../../helpers/mock-api';
import { expectTouchTarget } from '../../../helpers/targets';
import { MOCK_API_PORT } from '../../../mock-api/personas';

const BUTTON = 'button';
const BRAND = { mainColor: '#58358D', accentColor: '#F1B454' };
const MONTHS = 'Finished by month';
const DETAILS = 'Your details';
const DRAFT = 'Ines Lake';

test.skip(noMockApi, 'signs in through the mock API');
test.use({ viewport: { width: 390, height: 844 } });

test.beforeEach(async ({ request, signInAs }) => {
  const token = await signInAs('it-admin');
  await pickTheme(request, token, 'atlas');
  const saved = await request.put(`http://localhost:${MOCK_API_PORT}/admin/brand/look`, {
    headers: { authorization: `Bearer ${token}` },
    data: BRAND,
  });
  expect(saved.ok()).toBe(true);
  await signInAs('modules-learner');
});

/** The theme can adjust a brand color for contrast. Check every bar against that shade. */
async function expectBrandBars(main: Locator) {
  const color = await main.evaluate((node) => {
    const sample = document.createElement('span');
    sample.style.color = 'var(--teal)';
    node.append(sample);
    const ink = getComputedStyle(sample).color;
    sample.remove();
    return ink;
  });
  const bars = main.locator('a i, [data-kind="bars"] i');
  await expect(bars).toHaveCount(8);
  for (const bar of await bars.all()) {
    await expect(bar).toHaveCSS('background-color', color);
    await expect(bar).toHaveCSS('background-image', 'none');
  }
}

async function largeText(page: Page) {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });
  await expectNoHorizontalOverflow(page);
}

test('reads course progress and opens all six months', async ({ page }) => {
  await page.goto('/analytics');
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { name: 'Recent courses' })).toBeVisible();
  await expect(page.getByRole('navigation').getByText('Progress')).toBeVisible();
  await expect(main.getByRole('term')).toHaveText(['Done', 'Started', 'To start']);
  const covers = main.locator('[data-cover]');
  await expect(covers).toHaveCount(3);
  await expect
    .poll(() =>
      covers.evaluateAll((images) =>
        images.every((image) => image instanceof HTMLImageElement && image.naturalWidth > 0),
      ),
    )
    .toBe(true);
  const course = main.getByRole('link', { name: /Sales onboarding.*16%/ });
  await expectTouchTarget(course, 'Sales onboarding');
  await expect(course.locator('i')).toHaveAttribute('style', /width:\s*16%/);
  const months = main.getByRole(BUTTON, { name: MONTHS });
  await expectTouchTarget(months, MONTHS);
  await expect(months).toHaveAttribute('aria-expanded', 'false');
  await months.click();
  await expect(main.locator('[data-kind="bars"] i')).toHaveCount(6);
  await expectBrandBars(main);
  await expectNoHorizontalOverflow(page);
  await largeText(page);
});

/** The admin's coach and one message for everyone, then the learner's Progress page. */
async function openWithMessage(
  page: Page,
  request: APIRequestContext,
  signInAs: (persona: 'it-admin' | 'modules-learner') => Promise<string>,
) {
  const headers = { authorization: `Bearer ${await signInAs('it-admin')}` };
  const admin = `http://localhost:${MOCK_API_PORT}/admin`;
  const coach = { isOn: true, name: 'Maya', url: 'https://coach.example.org' };
  const message = {
    title: 'Room change',
    message: 'We meet in room 4.',
    audience: { kind: 'everyone' },
  };
  expect((await request.put(`${admin}/ai-coach`, { headers, data: coach })).ok()).toBe(true);
  expect((await request.post(`${admin}/notifications`, { headers, data: message })).ok()).toBe(
    true,
  );
  await signInAs('modules-learner');
  await page.goto('/analytics');
}

test('has the bell and the coach beside its title, and no account menu', async ({
  page,
  request,
  signInAs,
}) => {
  await openWithMessage(page, request, signInAs);
  const banner = page.getByRole('banner');
  const bell = banner.getByRole('link', { name: 'Notifications, 1 unread' });
  const coach = banner.getByRole(BUTTON, { name: 'Ask your coach' });
  const title = page.getByRole('main').getByRole('heading', { level: 1 });
  const middle = async (part: Locator) => {
    const box = (await part.boundingBox())!;
    return box.y + box.height / 2;
  };
  const words = () =>
    title.evaluate((heading) => {
      const range = document.createRange();
      range.selectNodeContents(heading);
      return range.getBoundingClientRect().right;
    });
  for (const width of [390, 360]) {
    await page.setViewportSize({ width, height: 844 });
    await expectTouchTarget(bell, 'Notifications');
    await expectTouchTarget(coach, 'Ask your coach');
    expect(Math.abs((await middle(bell)) - (await middle(title)))).toBeLessThanOrEqual(2);
    expect((await coach.boundingBox())!.x).toBeGreaterThan(await words());
    await expect(banner.locator('summary')).toBeHidden();
  }
  await largeText(page);
  await expect(coach).toBeHidden();
  await expect(bell).toBeInViewport({ ratio: 1 });
  expect((await bell.boundingBox())!.x).toBeGreaterThanOrEqual(await words());
  await bell.click();
  await expect(page.getByText('Room change')).toBeVisible();
});

test('keeps a draft when details close and the screen changes size', async ({ page }) => {
  await page.goto('/settings');
  const main = page.getByRole('main');
  const back = main.getByRole('link', { name: 'Back to Home' });
  await expectTouchTarget(back, 'Back');
  await expect(page.getByRole('banner')).toBeHidden();
  const details = main.getByRole(BUTTON, { name: DETAILS });
  await expectTouchTarget(details, DETAILS);
  await expect(details).toHaveCSS('min-height', '65px');
  await details.click();
  await main.getByRole(BUTTON, { name: 'Edit your name' }).click();
  const name = main.getByRole('textbox', { name: 'Your name' });
  await name.fill(DRAFT);
  await details.click();
  await main.getByRole(BUTTON, { name: 'Your data' }).click();
  await expect(main.getByRole(BUTTON, { name: 'Download my data' })).toBeVisible();
  await details.click();
  await expect(name).toHaveValue(DRAFT);
  await expect(main.getByRole(BUTTON, { name: 'Sign out' })).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await page.setViewportSize({ width: 700, height: 844 });
  await expect(details).toHaveCount(0);
  await expect(name).toHaveValue(DRAFT);
  await largeText(page);
  await expect(name).toHaveValue(DRAFT);
});
