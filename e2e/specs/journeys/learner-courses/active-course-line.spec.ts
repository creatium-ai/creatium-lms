import type { Locator } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { atEverySize } from '../../../helpers/every-size';
import { pickTheme } from '../../../helpers/learner-theme';
import { noMockApi } from '../../../helpers/mock-api';
import { expectTouchTarget } from '../../../helpers/targets';
import { LearnerPage } from '../../../pages/learner-page';

test.skip(noMockApi, 'signs in through the mock API');

/**
 * Where the letters of the first line about the lessons stand, and those of "Make active" or
 * "Active". Both have one font at one size, so letters at one height stand on one baseline.
 */
const linesOf = (cards: Locator) =>
  cards.evaluateAll((all) => {
    const letters = (part: Element) => {
      const range = document.createRange();
      range.selectNodeContents(part);
      const [first] = [...range.getClientRects()].filter(({ width }) => width > 1);
      const { fontSize, textDecorationLine } = getComputedStyle(part);
      return { bottom: first?.bottom ?? 0, fontSize, textDecorationLine };
    };
    return all.flatMap((card) => {
      const words = [...card.querySelectorAll('p > *')].find(
        (part) => part.getBoundingClientRect().width > 1,
      );
      const action = card.querySelector('[data-active] > span, button');
      if (!words || !action) {
        return [];
      }
      const [said, asked] = [letters(words), letters(action)];
      const end = (action.closest('[data-active]') ?? action).getBoundingClientRect().right;
      const text = action.closest('li')?.querySelector('b')?.parentElement?.closest('div');
      return [
        {
          title: card.querySelector('b')?.textContent,
          off: Math.round((said.bottom - asked.bottom) * 10) / 10,
          sizes: [said.fontSize, asked.fontSize],
          underlined: asked.textDecorationLine !== 'none',
          fromEnd: Math.round((text?.getBoundingClientRect().right ?? 0) - end),
        },
      ];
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
      for (const { title, off, sizes, underlined, fromEnd } of lines) {
        expect(Math.abs(off), `${title}: off the line`).toBeLessThanOrEqual(0.5);
        expect(sizes[0], `${title}: size`).toBe(sizes[1]);
        expect([underlined, fromEnd > 11 ? fromEnd : 0], `${title}: at the end`).toEqual([
          false,
          0,
        ]);
      }
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await expectTouchTarget(learner.button(/^Make active: /).first(), 'Make active');
  });
}
