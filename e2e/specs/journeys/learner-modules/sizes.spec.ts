import type { Locator } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { atEverySize } from '../../../helpers/every-size';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { EDGE_SIZES, SIZES } from '../../../helpers/sizes';
import { itemId, MODULE_COURSES } from '../../../mock-api/module-courses';
import { LearnerModulesPage } from '../../../pages/learner-modules-page';

const path = (key: 'onboarding' | 'biggest', place: number) =>
  `/courses/${MODULE_COURSES[key]}/items/${itemId(key, place)}`;
/** In the middle of the list, so it has to be scrolled to. */
const FAR = 95;
/** The faded part of the list is moved out of sight. */
const NO_FADE = '100% calc(100% + 40px)';

test.describe('a course made of modules, at every size', () => {
  test.slow();

  test('its modules, and one item with the list', async ({ page, signInAs }) => {
    const learner = new LearnerModulesPage(page);
    await signInAs('modules-learner');
    await learner.openCourse(MODULE_COURSES.onboarding);
    await atEverySize(page, () => expect(learner.heading('Sales onboarding')).toBeVisible());
    await learner.open(path('onboarding', 2));
    await atEverySize(page, () => expect(learner.outline).toBeVisible());
  });

  test('200 items and the longest names fit, and the open one is in view', async ({
    page,
    signInAs,
  }) => {
    const learner = new LearnerModulesPage(page);
    await signInAs('modules-learner');
    const overview = `/courses/${MODULE_COURSES.biggest}`;
    for (const address of ['/courses', overview, path('biggest', FAR)]) {
      await learner.open(address);
      for (const { name, width, height } of [...EDGE_SIZES, ...SIZES]) {
        await test.step(`${name}, ${width} x ${height}`, async () => {
          await page.setViewportSize({ width, height });
          await expectNoHorizontalOverflow(page);
        });
      }
    }
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.reload();
    await expect(learner.current).toBeInViewport();
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await expectNoA11yViolations(page);
  });

  test('the list fades where it goes on, and not where it ends', async ({ page, signInAs }) => {
    const learner = new LearnerModulesPage(page);
    const fade = () => learner.outline.evaluate((list) => getComputedStyle(list).maskSize);
    await page.setViewportSize({ width: 1280, height: 720 });
    await signInAs('modules-learner');
    await learner.open(path('onboarding', 2));
    await expect.poll(fade).toBe(NO_FADE);
    await learner.open(path('biggest', FAR));
    await expect.poll(fade).toBe('100% 100%');
    await learner.outline.evaluate((list) => list.scrollTo(0, list.scrollHeight));
    await expect.poll(fade).toBe(NO_FADE);
  });

  test('the lesson is in the middle under the menu, and opening a module does not move it', async ({
    page,
    signInAs,
  }) => {
    const learner = new LearnerModulesPage(page);
    await signInAs('modules-learner');
    const room = async () => {
      const box = async (part: Locator) => (await part.boundingBox())!;
      const [menu, back, card] = [
        await box(page.getByRole('banner')),
        await box(page.getByRole('main').getByRole('link', { name: 'Sales onboarding' })),
        await box(
          page
            .getByRole('main')
            .locator('section')
            .filter({ has: page.locator('h1') }),
        ),
      ];
      const { height } = page.viewportSize()!;
      return { above: back.y - menu.y - menu.height, below: height - card.y - card.height };
    };
    await page.setViewportSize({ width: 1440, height: 1000 });
    await learner.open(path('onboarding', 2));
    const before = await room();
    expect(Math.abs(before.above - before.below)).toBeLessThan(16);
    const closed = learner.outline.locator('[aria-expanded="false"]');
    while ((await closed.count()) > 0) {
      await closed.first().click();
    }
    expect(await room()).toEqual(before);

    await page.setViewportSize({ width: 1440, height: 640 });
    const short = await room();
    expect(short.above).toBeGreaterThanOrEqual(40);
    expect(short.below).toBeLessThan(0);
  });

  test('on a phone the end of the list scrolls clear of the bar with previous and next', async ({
    page,
    signInAs,
  }) => {
    const learner = new LearnerModulesPage(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await signInAs('modules-learner');
    await learner.open(path('onboarding', 2));
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const bar = page.getByRole('navigation', { name: 'Previous and next item' });
    const [list, steps] = [await learner.outline.boundingBox(), await bar.boundingBox()];
    expect(steps).toMatchObject({ x: 0, width: 390 });
    expect(list!.y + list!.height).toBeLessThan(steps!.y);
  });

  test('on a phone on its side the list is below the video, and turning keeps it playing', async ({
    page,
    signInAs,
  }) => {
    const learner = new LearnerModulesPage(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await signInAs('modules-learner');
    await learner.open(path('onboarding', 2));
    await learner.button('Play video').click();
    await expect.poll(() => learner.position()).toBeGreaterThan(0.5);
    const video = await learner.video.elementHandle();
    const boxes = async () => {
      const [player, list] = await Promise.all([
        learner.video.boundingBox(),
        learner.outline.boundingBox(),
      ]);
      return { player: player!, list: list! };
    };
    const upright = await boxes();
    expect(upright.list.y).toBeGreaterThan(upright.player.y + upright.player.height);

    await page.setViewportSize({ width: 844, height: 390 });
    const turned = await boxes();
    expect(turned.list.y).toBeGreaterThanOrEqual(turned.player.y + turned.player.height);
    expect(await video?.evaluate((element) => element.isConnected)).toBe(true);
    await expectNoHorizontalOverflow(page);
  });
});
