import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
import { cutByBar, isBehindBar, isUnderScrim, isFreeOnceScrolled, type Edges } from './under-bar';

/** WCAG 2.2 level AA, including the A and AA rules carried over from 2.0 and 2.1. */
export const WCAG_22_AA_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/** Until nothing is fading in or out: text halfway through a fade has no real contrast. */
async function untilStill(page: Page): Promise<void> {
  await page.evaluate(async () => {
    // One that follows the scrolling, not the time, never ends either.
    const ending = document
      .getAnimations()
      .filter(({ timeline }) => timeline === document.timeline)
      .filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity);
    await Promise.allSettled(ending.map((animation) => animation.finished));
  });
  await expect(page.locator('[data-state="closing"]')).toHaveCount(0);
}

type Violations = Awaited<ReturnType<AxeBuilder['analyze']>>['violations'];
type Found = Violations[number]['nodes'][number];

const TARGET_SIZE = 'target-size';
/** What WCAG 2.2 AA asks of a control, in px each way. */
const SMALLEST_TARGET = 24;

/** The bars that stay in sight while the page scrolls: the app's own, and one with a page's buttons. */
const stuckBars = (page: Page): Promise<Edges[]> =>
  page.evaluate(() =>
    [...document.querySelectorAll('header, main div')]
      .filter((bar) => getComputedStyle(bar).position === 'sticky')
      // Under a bar that fades in, it is the buttons on it that cover a control.
      .flatMap((bar) => [bar, ...bar.children])
      .map((part) => {
        const { top, bottom } = part.getBoundingClientRect();
        return { top, bottom };
      }),
  );

/**
 * Whether only a bar makes the control look too small, or a dialog keeps every press from it. One
 * wholly behind a bar shows nothing of where the bar ends, so that one has to come out when it is
 * scrolled. A control that cannot be measured stays a finding.
 */
async function isOnlyCovered(page: Page, found: Found, bars: readonly Edges[]): Promise<boolean> {
  const [selector] = found.target;
  const control = typeof selector === 'string' ? page.locator(selector) : null;
  const box = await control?.boundingBox();
  if (!control || !box) {
    return false;
  }
  if (await control.evaluate(isUnderScrim)) {
    return true;
  }
  const edges = { top: box.y, bottom: box.y + box.height };
  return (
    bars.some((bar) => cutByBar(edges, bar)) ||
    (bars.some((bar) => isBehindBar(edges, bar)) &&
      (await control.evaluate(isFreeOnceScrolled, SMALLEST_TARGET)))
  );
}

/**
 * A control scrolled under a sticky bar, in part or wholly, reads to axe as too small a target. It
 * is reached by scrolling, and only the page's length decides where it lands, so that one finding
 * was a lottery. Under the scrim of an open dialog no control of the page can be pressed at all, and
 * no scrolling brings it out. Every other finding stays, a control that is too small in plain view
 * included.
 */
async function withoutThoseCovered(page: Page, violations: Violations): Promise<Violations> {
  const sized = violations.find((violation) => violation.id === TARGET_SIZE);
  if (sized === undefined) {
    return violations;
  }
  const bars = await stuckBars(page);
  const nodes: Found[] = [];
  // One after the other: looking at a control may scroll the page for a moment.
  for (const found of sized.nodes) {
    if (!(await isOnlyCovered(page, found, bars))) {
      nodes.push(found);
    }
  }
  const others = violations.filter((violation) => violation !== sized);
  return nodes.length > 0 ? [...others, { ...sized, nodes }] : others;
}

export async function expectNoA11yViolations(page: Page): Promise<void> {
  // Next.js takes the old title away a moment before it adds the new page's; one must arrive.
  await expect(page).toHaveTitle(/\S/);
  await untilStill(page);
  // After a change the page loads again and has no title for a moment, so it is checked at the end.
  const axe = new AxeBuilder({ page }).withTags(WCAG_22_AA_TAGS).disableRules(['document-title']);
  const found = await axe.analyze();
  await expect(page).toHaveTitle(/\S/);
  const violations = await withoutThoseCovered(page, found.violations);
  const summary = violations.map(
    (violation) => `${violation.id} (${violation.nodes.length}): ${violation.help}`,
  );
  expect(summary, 'axe WCAG 2.2 AA violations').toEqual([]);
}
