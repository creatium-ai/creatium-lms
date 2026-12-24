import { hexToRgb } from '@open-lms/maker-ui';
import { paletteOf } from '../../_brand/palette';
import { lookOf } from './pick-color';

/** Far enough apart that anyone sees it. The most two colors can differ is 441. */
const CLEARLY = 40;

const distance = (one: string, other: string): number => {
  const [r, g, b] = hexToRgb(one);
  const [r2, g2, b2] = hexToRgb(other);
  return Math.hypot(r - r2, g - g2, b - b2);
};

/** What a button looks like once `color` is the company's: the same rule as on every page. */
export function buttonOf(color: string): { fill: string; words: string; darker: boolean } {
  const { action, onAction } = paletteOf(lookOf(color));
  return { fill: action, words: onAction, darker: distance(color, action) >= CLEARLY };
}
