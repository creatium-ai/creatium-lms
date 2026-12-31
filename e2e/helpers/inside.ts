import { expect, type Locator } from '@playwright/test';

const boxOf = async (part: Locator) => {
  const box = await part.boundingBox();
  expect(box).not.toBeNull();
  return box!;
};

/**
 * `part` lies within `around` on all four sides. What is too large is cut off or lies over its
 * neighbor, and the page does not scroll, so only the boxes tell.
 */
export async function expectInside(part: Locator, around: Locator): Promise<void> {
  // The two are measured one after the other, and the page may still settle after a new size.
  await expect(async () => {
    const [inner, outer] = [await boxOf(part), await boxOf(around)];
    expect(inner.x, 'its left end').toBeGreaterThanOrEqual(outer.x);
    expect(inner.x + inner.width, 'its right end').toBeLessThanOrEqual(outer.x + outer.width);
    expect(inner.y, 'its top').toBeGreaterThanOrEqual(outer.y);
    expect(inner.y + inner.height, 'its lower end').toBeLessThanOrEqual(outer.y + outer.height);
  }).toPass({ timeout: 5000 });
}
