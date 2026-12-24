import { rgbToHex } from '@open-lms/maker-ui';
import { toHsl } from '../../_brand/color';

const MOST = 3;
/** How much of the logo a color must fill. */
const LEAST_SHARE = 0.03;
const SOLID = 200;
/** Close shades are counted as one. */
const STEP = 32;
const FAR_HUES = 25;

interface Shade {
  count: number;
  sum: [number, number, number];
}

const average = ({ count, sum: [r, g, b] }: Shade): string =>
  rgbToHex([r / count, g / count, b / count]);

/** Grays, near white and near black say nothing about a company. */
function isColorful(color: string): boolean {
  const { s, l } = toHsl(color);
  return s >= 0.25 && l >= 0.12 && l <= 0.9;
}

const apart = (one: string, other: string): boolean => {
  const turn = Math.abs(toHsl(one).h - toHsl(other).h);
  return Math.min(turn, 360 - turn) >= FAR_HUES;
};

/** Up to three different colors out of a picture's pixels, the largest first. */
export function colorsIn(pixels: ArrayLike<number>): string[] {
  const shades = new Map<number, Shade>();
  let solid = 0;
  for (let at = 0; at + 3 < pixels.length; at += 4) {
    const [r = 0, g = 0, b = 0, alpha = 0] = [0, 1, 2, 3].map((n) => pixels[at + n]);
    if (alpha < SOLID) {
      continue;
    }
    solid += 1;
    const key = [r, g, b].reduce((sum, one) => sum * 8 + Math.floor(one / STEP), 0);
    const shade = shades.get(key) ?? { count: 0, sum: [0, 0, 0] };
    const [red, green, blue] = shade.sum;
    shades.set(key, { count: shade.count + 1, sum: [red + r, green + g, blue + b] });
  }
  return [...shades.values()]
    .filter(({ count }) => count >= solid * LEAST_SHARE)
    .sort((one, other) => other.count - one.count)
    .map(average)
    .filter(isColorful)
    .reduce<string[]>(
      (kept, color) => (kept.every((one) => apart(one, color)) ? [...kept, color] : kept),
      [],
    )
    .slice(0, MOST);
}
