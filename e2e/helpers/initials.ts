import { expect, type Page } from '@playwright/test';

/** What WCAG AA asks of small words. */
const READABLE = 4.5;
const LINEAR = { limit: 0.04045, flat: 12.92, shift: 0.055, power: 2.4 };
const WEIGHTS = [0.2126, 0.7152, 0.0722];

function light(color: string): number {
  const parts = /^rgb\((\d+), (\d+), (\d+)\)$/.exec(color)?.slice(1).map(Number);
  // A color one can see through has no contrast of its own.
  expect(parts, `${color} is solid`).toBeDefined();
  const { limit, flat, shift, power } = LINEAR;
  return (parts ?? [])
    .map((part) => part / 255)
    .map((part) => (part <= limit ? part / flat : ((part + shift) / (1 + shift)) ** power))
    .reduce((sum, part, index) => sum + part * (WEIGHTS[index] ?? 0), 0);
}

function contrast(one: string, other: string): number {
  const [dark = 0, bright = 0] = [light(one), light(other)].sort((a, b) => a - b);
  return (bright + 0.05) / (dark + 0.05);
}

/**
 * That the initials of people can be read. Axe does not say so in Room: the glass of a page is a
 * `::before`, and for all words on one of those it answers "not sure", which is no violation.
 */
export async function expectReadableInitials(page: Page): Promise<void> {
  const all = page.locator('main span[aria-hidden="true"]').filter({ hasText: /^\p{Lu}{1,2}$/u });
  const colors = await all.evaluateAll((circles) =>
    circles.map((circle) => {
      const { color, backgroundColor } = getComputedStyle(circle);
      return { initials: circle.textContent, color, backgroundColor };
    }),
  );
  for (const { initials, color, backgroundColor } of colors) {
    const found = contrast(color, backgroundColor);
    expect(found, `contrast of the initials ${initials}`).toBeGreaterThanOrEqual(READABLE);
  }
}
