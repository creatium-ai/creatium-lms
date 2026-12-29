import type { Locator } from '@playwright/test';

/** The sides on which something around the element clips the focus ring drawn outside it. */
export function cutBy(element: Locator): Promise<string[]> {
  return element.evaluate((node) => {
    const style = getComputedStyle(node);
    const out = parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset);
    const own = node.getBoundingClientRect();
    const cut = new Set<string>();
    for (let box = node.parentElement; box; box = box.parentElement) {
      // The page itself scrolls; it cuts nothing off.
      if (box === document.body || getComputedStyle(box).overflowX === 'visible') {
        continue;
      }
      const around = box.getBoundingClientRect();
      if (own.left - out < around.left) {
        cut.add('left');
      }
      if (own.right + out > around.right) {
        cut.add('right');
      }
    }
    return [...cut];
  });
}
