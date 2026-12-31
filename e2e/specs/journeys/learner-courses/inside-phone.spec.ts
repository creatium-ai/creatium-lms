import type { Locator } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { pickTheme } from '../../../helpers/learner-theme';
import { noMockApi } from '../../../helpers/mock-api';
import { expectTouchTarget } from '../../../helpers/targets';
import { itemId, MODULE_COURSES } from '../../../mock-api/module-courses';
import { MOCK_API_PORT } from '../../../mock-api/personas';
import { LearnerModulesPage } from '../../../pages/learner-modules-page';
import { LearnerPage } from '../../../pages/learner-page';

const ALL = 'All lessons';
const BACK = 'Back to Courses';
const BRAND = { mainColor: '#7B2CBF', accentColor: '#000000' };

/** Opens the list. A press before the page is alive does nothing, so it is pressed until it opens. */
async function openList(button: Locator): Promise<void> {
  await expect(async () => {
    if ((await button.getAttribute('aria-expanded')) === 'false') {
      await button.click();
    }
    await expect(button).toHaveAttribute('aria-expanded', 'true', { timeout: 1000 });
  }).toPass({ timeout: 15_000 });
}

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
});

test('opens a module, a lesson and the curriculum on a phone', async ({ page, signInAs }) => {
  const learner = new LearnerPage(page);
  await signInAs('modules-learner');
  await learner.openCourse(MODULE_COURSES.onboarding);
  await expect(learner.link(BACK)).toBeVisible();
  await expectTouchTarget(learner.link(BACK), BACK);
  await expect(page.getByRole('banner')).toBeHidden();
  await expect(learner.main.locator('[data-cover]')).toHaveCSS('height', '196px');
  await expect(learner.link('Continue')).toHaveCSS('background-color', 'rgb(123, 44, 191)');
  const basics = learner.button(/The basics.*1 of 3/);
  await expect(basics).toHaveAttribute('aria-expanded', 'false');
  await basics.click();
  const video = learner.link(/Why price objections happen/);
  await expect(video).toHaveCSS('min-height', '72px');
  await expect(video.getByRole('button')).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
  await video.click();
  await expect(learner.main.getByText('2 of 6', { exact: true })).toBeVisible();
  const more = learner.button(ALL);
  await expectTouchTarget(more, ALL);
  const next = learner.link(/Next lesson/);
  await expect(next).toBeVisible();
  // It waits at the bottom until the video plays, then it is part of the page, without the fade.
  const reach = learner.main.locator('[data-in-reach]');
  await expect(reach).toHaveCSS('position', 'fixed');
  await learner.button('Play video').click();
  await expect(reach).toHaveCSS('position', 'static');
  expect(await reach.evaluate((part) => getComputedStyle(part, '::before').content)).toBe('none');
  await more.click();
  await expect(more).toHaveAttribute('aria-expanded', 'true');
  await expect(learner.main.locator('[data-curriculum] [aria-current]')).toBeVisible();
  await expect(next).toBeHidden();
  await more.click();
  await expect(next).toBeVisible();
  await more.click();
  await expectNoHorizontalOverflow(page);
});

test('keeps the way on below a finished lesson while the list is open', async ({
  page,
  signInAs,
}) => {
  await signInAs('modules-learner');
  const learner = new LearnerModulesPage(page);
  await learner.open(`/courses/${MODULE_COURSES.onboarding}/items/${itemId('onboarding', 1)}`);
  await expect(learner.main.getByText('Lesson completed')).toBeVisible();
  await openList(learner.button(ALL));
  const reach = learner.main.locator('[data-in-reach]');
  await expect(reach).toHaveCSS('position', 'static');
  // Part of the page, so it covers no lesson of the list.
  const list = (await learner.main.locator('[data-curriculum]').boundingBox())!;
  const next = (await learner.next.boundingBox())!;
  expect(next.y).toBeGreaterThan(list.y + list.height);
  await expectNoHorizontalOverflow(page);
  await learner.next.click();
  await expect(learner.main.getByText('2 of 6', { exact: true })).toBeVisible();
});

test('opens a long list at the current lesson without moving the page', async ({
  page,
  signInAs,
}) => {
  await signInAs('modules-learner');
  const learner = new LearnerModulesPage(page);
  await learner.open(`/courses/${MODULE_COURSES.biggest}/items/${itemId('biggest', 95)}`);
  await openList(learner.button(ALL));
  await expect(learner.current).toBeInViewport();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test('reads a written lesson and opens its list at large text sizes', async ({
  page,
  signInAs,
}) => {
  await signInAs('book-learner');
  const learner = new LearnerPage(page);
  await learner.openCourse(MODULE_COURSES.book);
  const article = page.getByRole('article');
  await expect(article.getByRole('heading', { name: '1 Leaves' })).toBeVisible();
  const body = article.locator('p').first();
  await expect(body).toHaveCSS('font-size', '17px');
  await expect(body).toHaveCSS('line-height', '28px');
  await expectNoHorizontalOverflow(page);
  await page.setViewportSize({ width: 320, height: 640 });
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });
  await openList(learner.button(ALL));
  await expect(learner.main.locator('[data-curriculum] [aria-current]')).toBeVisible();
  await expectNoHorizontalOverflow(page);
});
