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

/** From how a color is written to how much light it gives, as WCAG has it. */
const CURVE = { limit: 0.04045, flat: 12.92, shift: 0.055, power: 2.4 };
const WEIGHTS = [0.2126, 0.7152, 0.0722];
const GLARE = 0.05;

function lightOf(color: Rgb): number {
  const { limit, flat, shift, power } = CURVE;
  return color
    .map((part) => part / 255)
    .map((part) => (part <= limit ? part / flat : ((part + shift) / (1 + shift)) ** power))
    .reduce((sum, part, at) => sum + part * (WEIGHTS[at] ?? 0), 0);
}

/** From 1, the same color, to 21, black on white. */
export function contrast(one: Rgb, other: Rgb): number {
  const [dark = 0, bright = 0] = [lightOf(one), lightOf(other)].sort((a, b) => a - b);
  return (bright + GLARE) / (dark + GLARE);
}

/** What is seen of a color that lets some of `behind` through. */
export const over = (color: Rgb, share: number, behind: Rgb): Rgb => {
  const mixed = (at: 0 | 1 | 2) => color[at] * share + behind[at] * (1 - share);
  return [mixed(0), mixed(1), mixed(2)];
};

/** White words read well on a card of glass, whatever lies behind it. axe cannot tell there. */
export async function expectWhiteReads(card: Locator): Promise<void> {
  for (const [across, down] of EDGE) {
    const color = await colorAt(card, across, down);
    expect(contrast(WHITE, color), `white on rgb(${color.join(' ')})`).toBeGreaterThanOrEqual(4.5);
  }
}
