import { expect, type Locator } from '@playwright/test';
import { colorAt, type Rgb } from './pixels';

const WHITE: Rgb = [255, 255, 255];
/** The edge of a card, inside its padding, where no word stands. */
const EDGE = [
  [0.012, 0.3],
  [0.012, 0.7],
  [0.988, 0.3],
  [0.988, 0.7],
  [0.5, 0.04],
] as const;

function lightOf(color: Rgb): number {
  const [r, g, b] = color.map((part) => {
    const share = part / 255;
    return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
  }) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const contrast = (one: Rgb, other: Rgb): number => {
  const [dark, light] = [lightOf(one), lightOf(other)].sort((a, b) => a - b) as [number, number];
  return (light + 0.05) / (dark + 0.05);
};

/** White words read well on a card of glass, whatever lies behind it. axe cannot tell there. */
export async function expectWhiteReads(card: Locator): Promise<void> {
  for (const [across, down] of EDGE) {
    const color = await colorAt(card, across, down);
    expect(contrast(WHITE, color), `white on rgb(${color.join(' ')})`).toBeGreaterThanOrEqual(4.5);
  }
}
