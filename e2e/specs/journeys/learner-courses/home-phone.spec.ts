import { expect, test } from '../../../fixtures/learner';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { pickTheme } from '../../../helpers/learner-theme';
import { noMockApi } from '../../../helpers/mock-api';
import { expectTouchTarget } from '../../../helpers/targets';
import { MOCK_API_PORT } from '../../../mock-api/personas';
import { LearnerPage } from '../../../pages/learner-page';

const WHITE = 'rgb(255, 255, 255)';
/** Invented brands, one with a black second color. The main color is darkened until words read on it. */
const BRANDS = [
  { mainColor: '#7B2CBF', accentColor: '#000000', button: WHITE, shown: '#7B2CBF' },
  { mainColor: '#1F7A5C', accentColor: '#C9D645', button: 'rgb(201, 214, 69)', shown: '#19624A' },
] as const;

test.skip(noMockApi, 'signs in through the mock API');
test.use({ viewport: { width: 390, height: 844 } });

test.describe('the home on a phone', () => {
  test.beforeEach(async ({ request, signInAs }) => {
    await pickTheme(request, await signInAs('it-admin'), 'atlas');
  });

  test('opens Courses with the search ready', async ({ page, signInAs }) => {
    const learner = new LearnerPage(page);
    await signInAs('modules-learner');
    await learner.open('/learner');
    const search = page.getByRole('banner').getByRole('link', { name: 'Search courses' });
    await expectTouchTarget(search, 'Search courses');
    await search.click();
    const field = page.getByRole('searchbox', { name: 'Search courses' });
    await expect(field).toBeFocused();
    await field.fill('data');
    await expect(learner.rows).toHaveCount(1);
    await expect(learner.link('Data privacy basics')).toBeVisible();
  });

  test('opens Courses at its top, however the page comes to the search', async ({
    page,
    signInAs,
  }) => {
    // Low enough for the list to scroll.
    await page.setViewportSize({ width: 390, height: 500 });
    const learner = new LearnerPage(page);
    await signInAs('modules-learner');
    await learner.open('/learner');
    await page.getByRole('banner').getByRole('link', { name: 'Search courses' }).click();
    const field = page.getByRole('searchbox', { name: 'Search courses' });
    await expect(field).toBeFocused();
    await expect(learner.rows.first()).toBeVisible();
    // Next.js does this only when the list is there before the page has changed.
    await field.evaluate((box) => box.scrollIntoView());
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await expect(page.getByRole('heading', { level: 1 })).toBeInViewport({ ratio: 1 });
    // The list can scroll, so the top is not just all there is.
    await learner.rows.last().scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  });

  test('has no search for someone without courses', async ({ page, signInAs }) => {
    const learner = new LearnerPage(page);
    await signInAs('new-learner');
    await learner.open('/learner');
    const empty = page.getByText('You don’t have any courses yet.', { exact: true });
    await expect(learner.main.locator(empty)).toBeVisible();
    await expect(empty.filter({ visible: true })).toHaveCount(1);
    await expect(page.getByRole('link', { name: 'Search courses' })).toBeHidden();
  });

  test('says how a course is doing to a screen reader too', async ({ page, signInAs }) => {
    const learner = new LearnerPage(page);
    await signInAs('modules-learner');
    await learner.open('/learner');
    const state = learner.main.getByRole('listitem').getByText('In progress').first();
    await expect(state).not.toHaveCSS('display', 'none');
    await expect(state).toHaveCSS('width', '1px');
  });

  for (const { button, shown, ...look } of BRANDS) {
    test(`takes the colors an admin picked: ${look.mainColor}`, async ({
      page,
      request,
      signInAs,
    }) => {
      const token = await signInAs('it-admin');
      const saved = await request.put(`http://localhost:${MOCK_API_PORT}/admin/brand/look`, {
        headers: { authorization: `Bearer ${token}` },
        data: look,
      });
      expect(saved.ok()).toBe(true);
      const learner = new LearnerPage(page);
      await signInAs('modules-learner');
      await learner.open('/learner');
      await expect(learner.link('Continue Sales onboarding')).toHaveCSS('background-color', button);
      const main = await page
        .locator('[data-company-look]')
        .evaluate((shell) => getComputedStyle(shell).getPropertyValue('--teal').trim());
      expect(main.toUpperCase()).toBe(shown);
      await expectNoHorizontalOverflow(page);
    });
  }
});
