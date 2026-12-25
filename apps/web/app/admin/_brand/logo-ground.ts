import { contrastRatio, rgbToHex } from '@open-lms/maker-ui';
import { CREAM } from '../../_brand/color';
import { useFromLogo } from './use-from-logo';

const SOLID = 200;
/** Under this a logo can hardly be made out. Its shape matters, not its words, so 4.5 is too much. */
const SEEN = 1.6;

/** Whether a logo is, all in all, too pale to be seen on a light tile. */
export function isPale(pixels: ArrayLike<number>): boolean {
  const sum: [number, number, number] = [0, 0, 0];
  let solid = 0;
  for (let at = 0; at + 3 < pixels.length; at += 4) {
    if ((pixels[at + 3] ?? 0) >= SOLID) {
      solid += 1;
      [0, 1, 2].forEach((n) => (sum[n as 0 | 1 | 2] += pixels[at + n] ?? 0));
    }
  }
  const [red, green, blue] = sum;
  return (
    solid > 0 && contrastRatio(rgbToHex([red / solid, green / solid, blue / solid]), CREAM) < SEEN
  );
}

/**
 * Whether a company's own logo goes on a light tile. A logo is mostly drawn for a white page, and
 * the menu can have the logo's own color, so only a pale one is left on the menu's color.
 */
export function useIsOnLight(logo: string | null): boolean {
  const pale = useFromLogo(logo, isPale, false);
  return logo !== null && !pale;
}
