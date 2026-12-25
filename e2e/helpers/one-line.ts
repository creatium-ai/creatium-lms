import type { Locator } from '@playwright/test';

/**
 * How many lines of text each element takes, by where its text is drawn. A label on a badge sits a
 * little off the text beside it, and is on the same line all the same.
 */
export const linesOf = (elements: Locator): Promise<number[]> =>
  elements.evaluateAll((all) => {
    const sameLine = 8;
    const middles = (element: Element): number[] => {
      const found: number[] = [];
      const texts = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      while (texts.nextNode()) {
        const range = document.createRange();
        range.selectNodeContents(texts.currentNode);
        found.push(...[...range.getClientRects()].map((box) => box.top + box.height / 2));
      }
      return found.sort((one, other) => one - other);
    };
    return all.map(
      (element) =>
        middles(element).filter((at, index, sorted) => {
          const before = sorted[index - 1];
          return before === undefined || at - before > sameLine;
        }).length,
    );
  });
