import process from 'node:process';
import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { FRONT_PAGE_URL } from '../../../helpers/ports';

test.use({ baseURL: FRONT_PAGE_URL });
test.skip(!!process.env.E2E_BASE_URL, 'A deployed LMS has its own front page setting.');

const HEADING = /The LMS\s*your company\s*actually\s+owns/;
const LONG_NAME = 'Acme Corporation Learning and Growth LMS';

/** The page clips what sticks out, so the page itself never scrolls sideways: look at the parts. */
async function expectHeaderFits(page: Page): Promise<void> {
  const parts = await page
    .locator(
      'header > a, header > nav > a:visible, header > div > a:visible, header summary:visible',
    )
    .evaluateAll((all) => all.map((one) => one.getBoundingClientRect().toJSON() as DOMRect));
  const width = page.viewportSize()?.width ?? 0;
  expect(parts.filter(({ left, right }) => left < 0 || right > width)).toEqual([]);
  const covered = parts.filter((one, at) =>
    parts.some((other, i) => i > at && one.right > other.left + 1),
  );
  expect(covered).toEqual([]);
}

test('a visitor reads the front page and goes on to sign-up', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(HEADING);
  await expectHeaderFits(page);
  await page.getByRole('link', { name: 'Sign up' }).first().click();
  await expect(page).toHaveURL(/\/sign-up$/);
});

test('a visitor logs in from the front page', async ({ page }) => {
  await page.goto('/');
  const menu = page.locator('summary[aria-label="Menu"]');
  if (await menu.isVisible()) {
    await menu.click();
  }
  await page.getByRole('link', { name: 'Log in' }).locator('visible=true').click();
  await expect(page).toHaveURL(/\/sign-in$/);
});

test('the front page has no accessibility problems and loads none of the app', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const scripts: string[] = [];
  page.on('request', (request) => {
    if (request.resourceType() === 'script') {
      scripts.push(new URL(request.url()).pathname);
    }
  });
  await page.goto('/');
  await expectNoA11yViolations(page);
  expect(scripts.sort()).toEqual(['/assets/site/alive.js', '/assets/site/site.js']);
});

test('the front page fits a narrow phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Sign up' }).first()).toBeInViewport();
  await expectHeaderFits(page);
  // Nothing in the install cards is wider than its place.
  const cut = await page
    .locator('#install pre, #install a')
    .evaluateAll((all) =>
      all.filter((one) => one.scrollWidth > one.clientWidth).map((one) => one.textContent),
    );
  expect(cut).toEqual([]);
});

for (const width of [320, 390, 768, 900, 1280]) {
  test(`a long name leaves the buttons on the screen at ${width} pixels`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/');
    await page.locator('header > a span').evaluate((name, text) => {
      name.textContent = text;
    }, LONG_NAME);
    await expectHeaderFits(page);
  });
}

test('a missing file of the page is a 404, and other addresses there are pages', async ({
  request,
}) => {
  const file = await request.get('/assets/site/img/missing.svg');
  expect(file.status()).toBe(404);
  expect(file.headers()['cache-control']).toBe('no-store');
  const picture = await request.get('/assets/site/img/dusk.webp');
  expect(picture.headers()['cache-control']).toBe('public, max-age=604800');
  const page = await request.get('/assets/unknown');
  expect(page.headers()['x-robots-tag']).toBe('noindex');
});

test('someone signed in goes straight to their LMS', async ({ page, signInAs }) => {
  await signInAs('learner');
  await page.goto('/');
  await expect(page).toHaveURL(/\/learner$/);
});

test('a company keeps its own sign-in page, which search engines leave out', async ({ page }) => {
  const answer = await page.goto('/north-school');
  expect(answer?.headers()['x-robots-tag']).toBe('noindex');
  await expect(page.getByRole('heading', { level: 1 })).not.toHaveText(HEADING);
});
