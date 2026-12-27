import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { pickTheme } from '../../../helpers/learner-theme';
import { noMockApi } from '../../../helpers/mock-api';

test.skip(noMockApi, 'signs in through the mock API');

/** From here on the course stands beside its modules. */
const FIRST = 1080;
/** From here on its card is as wide as it gets. */
const FULL = 1100;
const WIDEST_CARD = 420;

const boxes = async (page: Page) => {
  const course = await page.getByRole('region', { name: 'Active course' }).boundingBox();
  const modules = await page.getByRole('list', { name: 'Modules' }).boundingBox();
  if (course === null || modules === null) {
    throw new Error('The course and its modules are on screen.');
  }
  return { course, modules };
};

test('the course stands beside its modules from 1080 pixels on', async ({
  page,
  request,
  signInAs,
  isMobile,
}) => {
  test.skip(isMobile, 'a phone is never this wide');
  await pickTheme(request, await signInAs('it-admin'), 'paper');
  await signInAs('modules-learner');
  await page.goto('/learner');

  await page.setViewportSize({ width: FIRST - 1, height: 768 });
  const under = await boxes(page);
  expect(under.modules.y).toBeGreaterThan(under.course.y + under.course.height);

  for (const width of [FIRST, FULL - 1, FULL, 1280]) {
    await test.step(`${width} wide`, async () => {
      await page.setViewportSize({ width, height: 768 });
      const { course, modules } = await boxes(page);
      expect(modules.x).toBeGreaterThan(course.x + course.width);
      expect(modules.y).toBeCloseTo(course.y, 0);
      expect(course.width).toBeGreaterThan(WIDEST_CARD - 10);
      expect(course.width).toBeLessThanOrEqual(WIDEST_CARD);
      await expectNoHorizontalOverflow(page);
      await expectNoA11yViolations(page);
    });
  }
  expect((await boxes(page)).course.width).toBe(WIDEST_CARD);
});
