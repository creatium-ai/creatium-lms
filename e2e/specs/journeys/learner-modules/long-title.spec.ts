import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { itemId, MODULE_COURSES } from '../../../mock-api/module-courses';
import { LearnerModulesPage } from '../../../pages/learner-modules-page';

const COURSE = `/courses/${MODULE_COURSES.biggest}`;
const LESSON = `${COURSE}/items/${itemId('biggest', 95)}`;
const NO_LESSON = `${COURSE}/items/${itemId('onboarding', 1)}`;
const WIDTHS = [360, 390, 768, 1440];
const ARROW = 16;

const toCourse = (page: Page): Locator =>
  page.getByRole('main').getByRole('link', { name: /^(Back to )?Everything about/ });

/** Lines of text need room between them, and the arrow gives none of its own up for them. */
async function expectReadable(link: Locator): Promise<void> {
  const { spacing, arrow } = await link.evaluate((element) => {
    const text = getComputedStyle(element.querySelector('span') ?? element);
    return {
      spacing: parseFloat(text.lineHeight) / parseFloat(text.fontSize),
      arrow: element.querySelector('svg')?.getBoundingClientRect().width,
    };
  });
  expect(spacing, 'line height').toBeGreaterThanOrEqual(1.4);
  expect(arrow, 'arrow').toBe(ARROW);
}

async function expectReadableAtEveryWidth(page: Page): Promise<void> {
  for (const width of WIDTHS) {
    await test.step(`${width} wide`, async () => {
      await page.setViewportSize({ width, height: 844 });
      await expectReadable(toCourse(page));
      await expectNoHorizontalOverflow(page);
      await expectNoA11yViolations(page);
    });
  }
}

test('the way back to a course with a very long name stays readable', async ({
  page,
  signInAs,
}) => {
  await signInAs('modules-learner');
  await new LearnerModulesPage(page).open(LESSON);
  await expectReadableAtEveryWidth(page);
});

test('so does the way back from a lesson that is not there, in both themes', async ({
  page,
  signInAs,
}) => {
  await signInAs('modules-learner');
  await page.goto(NO_LESSON);
  await expectReadableAtEveryWidth(page);

  await test.step('in the other theme', async () => {
    await signInAs('it-admin');
    await page.goto('/admin/brand');
    await page.getByRole('radio', { name: 'Paper' }).focus();
    await page.keyboard.press('ArrowRight');
    await page.getByRole('button', { name: 'Publish', exact: true }).click();
    await expect(page.getByText('Published. People see it')).toBeVisible();
    // The page is still reading itself again: leaving now would count as a request that failed.
    await page.waitForLoadState('networkidle');
    await signInAs('modules-learner');
    await page.goto(NO_LESSON);
    await expectReadableAtEveryWidth(page);
  });
});
