import process from 'node:process';
import { expect, test } from '../../../fixtures/test';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { FRONT_PAGE_URL } from '../../../helpers/ports';

test.use({ baseURL: FRONT_PAGE_URL });
test.skip(!!process.env.E2E_BASE_URL, 'A deployed LMS has its own front page setting.');

const HEADING = /The LMS\s*your company\s*actually\s+owns/;

test('a visitor reads the front page and goes on to sign-up', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(HEADING);
  await expectNoHorizontalOverflow(page);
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
  await expectNoHorizontalOverflow(page);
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
