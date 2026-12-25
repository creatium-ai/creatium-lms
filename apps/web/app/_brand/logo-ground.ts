import { contrastRatio, rgbToHex } from '@open-lms/maker-ui/colors';
import { CREAM } from './color';
import { useFromLogo } from './use-from-logo';

const SOLID = 200;
/** Under this a logo can hardly be made out. Its shape matters, not its words, so 4.5 is too much. */
const SEEN = 1.6;

/** The outline counts thin letters too, which are not quite solid once the logo is made small. */
const DRAWN = 128;
/** With this much of its outline pale, a light tile takes a part of the logo with it: its words. */
const LOST = 0.4;

type Pixels = ArrayLike<number>;

const isSeen = (color: [number, number, number]): boolean =>
  contrastRatio(rgbToHex(color), CREAM) >= SEEN;

function isPaleAllOver(pixels: Pixels): boolean {
  const sum: [number, number, number] = [0, 0, 0];
  let solid = 0;
  for (let at = 0; at + 3 < pixels.length; at += 4) {
    if ((pixels[at + 3] ?? 0) >= SOLID) {
      solid += 1;
      [0, 1, 2].forEach((n) => (sum[n as 0 | 1 | 2] += pixels[at + n] ?? 0));
    }
  }
  const [red, green, blue] = sum;
  return solid > 0 && !isSeen([red / solid, green / solid, blue / solid]);
}

/** Whether a pixel is drawn and has nothing on one of its four sides. */
function isOutline(pixels: Pixels, width: number, pixel: number): boolean {
  const column = pixel % width;
  const isNothing = (other: number): boolean => (pixels[other * 4 + 3] ?? 255) < DRAWN;
  return (
    !isNothing(pixel) &&
    ((column > 0 && isNothing(pixel - 1)) ||
      (column < width - 1 && isNothing(pixel + 1)) ||
      isNothing(pixel - width) ||
      isNothing(pixel + width))
  );
}

/** Whether much of what meets the page is pale. Pale words inside a colored shape do not. */
function hasPaleOutline(pixels: Pixels, width: number): boolean {
  let outline = 0;
  let pale = 0;
  for (let pixel = 0; pixel * 4 < pixels.length; pixel += 1) {
    if (isOutline(pixels, width, pixel)) {
      const at = pixel * 4;
      outline += 1;
      pale += isSeen([pixels[at] ?? 0, pixels[at + 1] ?? 0, pixels[at + 2] ?? 0]) ? 0 : 1;
    }
  }
  return outline > 0 && pale >= outline * LOST;
}

/**
 * Whether a light tile would lose the logo: it is pale all in all, or a good part of it is, such as
 * white words beside a dark mark.
 */
export const isPale = (pixels: Pixels, width = 0): boolean =>
  isPaleAllOver(pixels) || (width > 0 && hasPaleOutline(pixels, width));

const takesTile = (pixels: Pixels, width: number): boolean => !isPale(pixels, width);

/**
 * Whether a company's own logo goes on a light tile. A logo is mostly drawn for a white page, and
 * the menu can have the logo's own color, so only one a light tile would lose is left without.
 * `untilRead` answers while the logo is read, and when the browser may not read it.
 */
export function useIsOnLight(logo: string | null, untilRead = true): boolean {
  const found = useFromLogo(logo, takesTile, untilRead);
  return logo !== null && found;
}
