import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { change } from '../../../helpers/learning';
import { pickTheme } from '../../../helpers/learner-theme';
import { LearnerPage } from '../../../pages/learner-page';

/** The veil of the room that lifts off a page once its loading shapes are gone. */
const veilOf = (page: Page) =>
  new LearnerPage(page).main.evaluate((main) => {
    const { animationName, opacity, pointerEvents } = getComputedStyle(main, '::after');
    return { lifts: animationName !== 'none', opacity, pointerEvents };
  });

/** Nothing in the page moves or fades any more, so what starts from here on is new. */
const isStill = (main: Element): boolean =>
  main.getAnimations({ subtree: true }).every(({ playState }) => playState === 'finished');

const SHAPES_OF_A_CARD = 3;
/** Slow enough that every page is seen while it loads. */
const SLOW = { action: 'slow-answers', count: 300 } as const;

/** Settings opens from the account menu, every other page from the menu. */
async function press(page: Page, name: string): Promise<void> {
  if (name === 'Settings') {
    const header = page.getByRole('banner');
    await header.locator('summary').click();
    await header.getByRole('link', { name, exact: true }).click();
    return;
  }
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name }).click();
}

/** Goes to another page by the menu; returns how many shapes the page had while it loaded. */
async function shapesOnTheWayTo(page: Page, name: string): Promise<number> {
  const { main } = new LearnerPage(page);
  const loading = main.locator('[aria-busy="true"]');
  await expect(loading).toHaveCount(0);
  // Watching has to start before the click: a loading screen can be gone within 300 ms.
  const seen = await main.evaluateHandle((root) => {
    const shapes: number[] = [];
    new MutationObserver(() => {
      shapes.push(root.querySelectorAll('[aria-busy="true"] [data-maker-skeleton]').length);
    }).observe(root, { childList: true, subtree: true });
    return shapes;
  });
  await press(page, name);
  await expect.poll(() => seen.evaluate((shapes) => Math.max(0, ...shapes))).toBeGreaterThan(0);
  await expect(loading).toHaveCount(0);
  return seen.evaluate((shapes) => Math.max(...shapes));
}

test.describe('changing pages', () => {
  test('a page comes in softly, and nothing is left over it', async ({ page, signInAs }) => {
    const learner = new LearnerPage(page);
    await signInAs('learner');
    await learner.open();
    await expect(learner.heading('My courses')).toBeVisible();
    await expect
      .poll(() => veilOf(page))
      .toEqual({ lifts: true, opacity: '0', pointerEvents: 'none' });
  });

  test('it does not come in again when the list is filtered', async ({ page, signInAs }) => {
    const learner = new LearnerPage(page);
    await signInAs('learner');
    await learner.open();
    await expect(learner.heading('My courses')).toBeVisible();
    await expect.poll(() => learner.main.evaluate(isStill)).toBe(true);
    const started = await learner.main.evaluateHandle((main) => {
      const veils: string[] = [];
      main.addEventListener('animationstart', (event) => {
        veils.push((event as AnimationEvent).pseudoElement);
      });
      return veils;
    });
    await learner.showFinished();
    await expect(learner.row('Welcome and induction')).toBeVisible();
    expect(await started.evaluate((veils) => veils.includes('::after'))).toBe(false);
  });

  test('with reduced motion it is simply there', async ({ page, signInAs }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const learner = new LearnerPage(page);
    await signInAs('learner');
    await learner.open();
    await expect(learner.heading('My courses')).toBeVisible();
    expect(await veilOf(page)).toMatchObject({ lifts: false, opacity: '0' });
  });

  test('a page known to be empty loads as the few shapes it is', async ({
    page,
    request,
    signInAs,
  }) => {
    const learner = new LearnerPage(page);
    const token = await signInAs('new-learner');
    await change(request, token, { action: 'no-connectors' });
    await change(request, token, { action: 'no-coach-memory' });
    await change(request, token, SLOW);
    await learner.open('/learner');
    await expect(learner.main.getByRole('heading', { name: 'No courses yet' })).toBeVisible();
    expect(await shapesOnTheWayTo(page, 'Courses')).toBe(SHAPES_OF_A_CARD);
    const first = await shapesOnTheWayTo(page, 'Settings');
    await test.step('nobody knows yet about the settings on the first visit', async () => {
      expect(first).toBeGreaterThan(SHAPES_OF_A_CARD);
      await expect(page.getByRole('region', { name: 'Your profile' })).toBeVisible();
      await expect(page.getByRole('region', { name: 'Your apps' })).toHaveCount(0);
    });
    await test.step('Home too', async () => {
      expect(await shapesOnTheWayTo(page, 'Home')).toBe(SHAPES_OF_A_CARD);
    });
    await test.step('Settings then has only the shapes of the profile it always has', async () => {
      const second = await shapesOnTheWayTo(page, 'Settings');
      expect(second).toBeGreaterThan(SHAPES_OF_A_CARD);
      expect(second).toBeLessThan(first);
    });
  });

  test('Settings keeps its full shapes when coaches remember', async ({
    page,
    request,
    signInAs,
  }) => {
    const learner = new LearnerPage(page);
    const token = await signInAs('new-learner');
    await change(request, token, { action: 'no-connectors' });
    await change(request, token, SLOW);
    await learner.open('/learner');
    await expect(learner.main.getByRole('heading', { name: 'No courses yet' })).toBeVisible();
    const first = await shapesOnTheWayTo(page, 'Settings');
    await expect(
      page.getByRole('heading', { name: 'What coaches and roleplays remember' }),
    ).toBeVisible();
    await shapesOnTheWayTo(page, 'Home');
    expect(await shapesOnTheWayTo(page, 'Settings')).toBe(first);
  });

  test('a page with courses loads in its full shape', async ({ page, request, signInAs }) => {
    const learner = new LearnerPage(page);
    const token = await signInAs('learner');
    await change(request, token, { action: 'no-skills' });
    await change(request, token, SLOW);
    await learner.open('/learner');
    await expect(page.getByRole('region', { name: 'Active course' })).toBeVisible();
    expect(await shapesOnTheWayTo(page, 'Courses')).toBeGreaterThan(SHAPES_OF_A_CARD);
    expect(await shapesOnTheWayTo(page, 'Home')).toBeGreaterThan(SHAPES_OF_A_CARD);
  });
});

/** What the page looked like each time it changed while it loaded, and where its heading stood. */
const watchLoading = (page: Page) =>
  new LearnerPage(page).main.evaluateHandle((root) => {
    const seen: { words: string; top: number | null }[] = [];
    new MutationObserver(() => {
      const shapes = root.querySelector('[aria-busy="true"]');
      if (shapes) {
        const top = shapes.querySelector('h1')?.getBoundingClientRect().top ?? null;
        seen.push({ words: shapes.textContent ?? '', top });
      }
    }).observe(root, { childList: true, subtree: true });
    return seen;
  });

for (const theme of ['atlas', 'paper', 'studio'] as const) {
  test(`${theme}: the bell opens the shape of the notifications, never that of Home`, async ({
    page,
    request,
    signInAs,
  }) => {
    await pickTheme(request, await signInAs('it-admin'), theme);
    const learner = new LearnerPage(page);
    await change(request, await signInAs('modules-learner'), SLOW);
    await learner.open('/learner');
    await expect(learner.main.locator('[aria-busy="true"]')).toHaveCount(0);
    const seen = await watchLoading(page);
    await page.getByRole('link', { name: 'Notifications' }).click();
    const heading = page.getByRole('heading', { level: 1, name: 'Notifications' });
    await expect(heading).toBeVisible();
    const shapes = await seen.evaluate((all) => all);
    expect(shapes.length).toBeGreaterThan(0);
    const top = await heading.evaluate((title) => title.getBoundingClientRect().top);
    for (const shape of shapes) {
      expect(shape.words).not.toContain('Your courses');
      expect(shape.top).toBeCloseTo(top, 0);
    }
  });
}
