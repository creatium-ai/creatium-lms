// Lessons that open in order: what a learner sees of a lesson whose turn has not come.
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { expectInside } from '../../../helpers/inside';
import { change, stored } from '../../../helpers/learning';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { pickTheme } from '../../../helpers/learner-theme';
import { expectTouchTarget } from '../../../helpers/targets';
import { itemId, MODULE_COURSES } from '../../../mock-api/module-courses';
import { LearnerModulesPage } from '../../../pages/learner-modules-page';

const ONBOARDING = MODULE_COURSES.onboarding;
const lesson = (place: number) => `/courses/${ONBOARDING}/items/${itemId('onboarding', place)}`;
const IN_ORDER = { action: 'in-order' as const, courseId: ONBOARDING };
const AFTER = 'Opens after Why price objections happen';
const SAVE_WITHIN = { timeout: 15_000 };

/** The link, its arrow and every word of it lie within the message, on phones and a tablet. */
async function expectLinkInItsBox(page: Page, link: Locator, box: Locator): Promise<void> {
  for (const width of [320, 390, 768]) {
    await page.setViewportSize({ width, height: 800 });
    await expectInside(link, box);
    await expectInside(link.locator('svg'), box);
    const lines = await link.evaluate((node) => {
      const { lineHeight, fontSize } = getComputedStyle(node);
      return parseFloat(lineHeight) / parseFloat(fontSize);
    });
    expect(lines, 'room between the lines of a wrapped link').toBeGreaterThanOrEqual(1.3);
    expect(await link.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
  }
}

test.describe('a course whose lessons open in order', () => {
  test('a typed address says why, leads to the right lesson, and finishing opens the next', async ({
    page,
    request,
    signInAs,
  }) => {
    const learner = new LearnerModulesPage(page);
    const token = await signInAs('modules-learner');
    await change(request, token, IN_ORDER);
    await learner.open(lesson(3));

    await test.step('the locked lesson starts nothing', async () => {
      await expect(learner.main.getByText('This lesson is not open yet')).toBeVisible();
      await expect(learner.main).toContainText(AFTER);
      await learner.showItems();
      await expect(learner.inOutline('Our pricing page')).toHaveCount(0);
      expect((await stored(request, token, ONBOARDING)).calls.launch).toBe(0);
      await expectNoA11yViolations(page);
      await expectNoHorizontalOverflow(page);
      const go = learner.link('Go to Why price objections happen');
      await expectTouchTarget(go, 'Go to the lesson');
      await go.click();
    });

    await test.step('a page that could not be opened adds nothing to a locked lesson', async () => {
      await learner.open(`${lesson(3)}?open=failed`);
      await expect(learner.main.getByText('This lesson is not open yet')).toBeVisible();
      await expect(learner.main).not.toContainText('could not be opened');
      await learner.open(lesson(2));
    });

    await test.step('finishing it opens the next one, without a reload', async () => {
      await expect(learner.heading('Why price objections happen')).toBeVisible();
      await expect(learner.next).toHaveCount(0);
      await learner.button('Play video').click();
      await expect(learner.itemCompleted).toBeVisible(SAVE_WITHIN);
      await expect(learner.next).toHaveAccessibleName('Next lesson: Our pricing page');
      await learner.showItems();
      await expect(learner.inOutline('Our pricing page')).toBeVisible();
    });
  });

  const LOOKS = ['studio', 'paper', 'atlas'] as const;
  for (const look of LOOKS) {
    test(`${look}: the link of a locked lesson stays in its box, however long the name`, async ({
      page,
      request,
      signInAs,
    }) => {
      const learner = new LearnerModulesPage(page);
      await pickTheme(request, await signInAs('it-admin'), look);
      await change(request, await signInAs('modules-learner'), IN_ORDER);
      await learner.open(lesson(3));
      const box = learner.main.locator('[data-tone="neutral"]');
      const go = learner.link('Go to Why price objections happen');
      await expectLinkInItsBox(page, go, box);
      // A name of one long word, put in the link where it stands.
      await go.evaluate((node) => {
        node.firstChild!.textContent = `Go to ${'Preisverhandlungsgespraech'.repeat(3)}`;
      });
      await expectLinkInItsBox(page, box.getByRole('link'), box);
      await expectNoHorizontalOverflow(page);
    });
  }

  for (const look of LOOKS) {
    test(`${look}: the course names what a lesson waits for, and it is no link`, async ({
      page,
      request,
      signInAs,
    }) => {
      const learner = new LearnerModulesPage(page);
      await pickTheme(request, await signInAs('it-admin'), look);
      const token = await signInAs('modules-learner');
      await change(request, token, IN_ORDER);
      await learner.openCourse(ONBOARDING);
      await expect(learner.heading('Sales onboarding')).toBeVisible();
      const module = learner.main.getByRole('button', { name: /The basics/ });
      if ((await module.count()) > 0 && (await module.getAttribute('aria-expanded')) === 'false') {
        await module.click();
      }
      await expect(learner.main).toContainText(AFTER);
      await expect(learner.main.getByRole('link', { name: /Our pricing page/ })).toHaveCount(0);
      await expectNoA11yViolations(page);
      await expectNoHorizontalOverflow(page);
    });
  }
});

// A lesson begun before the switch stays open, ahead of ones that are still locked.
const LINKED = MODULE_COURSES.linked;
const fifth = `/courses/${LINKED}/items/${itemId('linked', 5)}`;

test('finishing a lesson begun ahead offers nothing that is still locked', async ({
  page,
  context,
  request,
  signInAs,
}) => {
  const learner = new LearnerModulesPage(page);
  const token = await signInAs('linked-learner');
  const openPage = async () => {
    await learner.open(fifth);
    const [tab] = await Promise.all([
      context.waitForEvent('page'),
      learner.button(/^Open the page/).click(),
    ]);
    await tab.close();
  };
  await openPage();
  await change(request, token, { action: 'in-order', courseId: LINKED });
  await openPage();

  // The course is not read again: the page has to work out what is locked by itself.
  await page.route('**/*', (route) => {
    const { url, headers } = { url: route.request().url(), headers: route.request().headers() };
    return url.includes('/outline') || headers['rsc'] ? undefined : route.fallback();
  });
  await learner.button('I have finished').click(SAVE_WITHIN);
  await expect(learner.itemCompleted).toBeVisible(SAVE_WITHIN);
  await expect(learner.previous).toHaveCount(0);
  await expect(learner.next).toHaveCount(0);
  const onwards = learner.link(/^See the .*still to do$/);
  await expect(onwards).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await expectNoA11yViolations(page);
  await learner.showItems();
  await expect(learner.inOutline('The one-page guide')).toHaveCount(0);
  await expect(learner.outline).toContainText('Opens after Plan your next call');
});
