import type { Locator } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { atEverySize } from '../../../helpers/every-size';
import { pickTheme } from '../../../helpers/learner-theme';
import { noMockApi } from '../../../helpers/mock-api';
import { expectTouchTarget } from '../../../helpers/targets';
import { LearnerPage } from '../../../pages/learner-page';

test.skip(noMockApi, 'signs in through the mock API');

/** From a tablet on the text has this much room to the edge of its card. On a phone none. */
const CARD_ROOM = 21;

/**
 * Where the letters of the first line about the lessons stand, and those of "Make active" or
 * "Active". Both have one font at one size, so letters at one height stand on one baseline.
 */
const linesOf = (cards: Locator) =>
  cards.evaluateAll((all) => {
    const edges = (part: Element): DOMRect[] => {
      const range = document.createRange();
      range.selectNodeContents(part);
      return [...range.getClientRects()].filter(({ width }) => width > 1);
    };
    const letters = (part: Element) => {
      const { fontSize, textDecorationLine } = getComputedStyle(part);
      const { bottom = 0, right = 0 } = edges(part)[0] ?? {};
      return { bottom, right, fontSize, isUnderlined: textDecorationLine !== 'none' };
    };
    const actionOf = (card: Element) => card.querySelector('[data-active] > span, button');
    const wordsOf = (card: Element) =>
      [...card.querySelectorAll('p > *')].find((part) => part.getBoundingClientRect().width > 1);
    const rightOf = (part: Element) => part.getBoundingClientRect().right;
    return all.flatMap((card) => {
      const [words, action] = [wordsOf(card), actionOf(card)];
      if (!words || !action) {
        return [];
      }
      const [said, asked] = [letters(words), letters(action)];
      const pill = card.querySelector('[data-active]');
      const toEnd = Math.round(rightOf(card) - (pill ? rightOf(pill) : asked.right));
      return [{ title: card.querySelector('b')?.textContent, said, asked, toEnd }];
    });
  });

// "modules-learner" has a due date and a new lesson, "learner" a course of each kind.
for (const who of ['modules-learner', 'learner'] as const) {
  test(`"Make active" stands on the line about the lessons, for ${who}`, async ({
    page,
    request,
    signInAs,
  }) => {
    await pickTheme(request, await signInAs('it-admin'), 'paper');
    await signInAs(who);
    const learner = new LearnerPage(page);
    await learner.open();
    await expect(learner.activeCourse.getByText('Active', { exact: true })).toBeVisible();
    await atEverySize(page, async () => {
      const lines = await linesOf(learner.rows);
      expect(lines.length).toBeGreaterThan(2);
      for (const { title, said, asked, toEnd } of lines) {
        expect(Math.abs(said.bottom - asked.bottom), `${title}: off the line`).toBeLessThan(0.6);
        expect(asked.fontSize, `${title}: size`).toBe(said.fontSize);
        expect([0, CARD_ROOM], `${title}: at the end`).toContain(toEnd);
        expect(asked.isUnderlined, `${title}: underlined`).toBe(false);
      }
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await expectTouchTarget(learner.button(/^Make active: /).first(), 'Make active');
  });
}
