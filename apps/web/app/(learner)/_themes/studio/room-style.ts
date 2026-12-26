import type { BrandLook } from '@open-lms/contracts';
import type { CSSProperties } from 'react';
import { readable, toHex, toHsl, wordsOn } from '../../../_brand/color';
import { lessonColors } from '../../../_brand/lesson-colors';
import { drawnLook, paletteOf, sameLook, STANDARD_LOOK } from '../../../_brand/palette';

const channels = (hex: string): string =>
  [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16)).join(' ');

/**
 * What a look changes in the Room theme, as CSS variables. It stays dark glass over the picture:
 * the accent fills the buttons, where it shows best, and the main color tints the glass. The
 * standard look sets nothing.
 */
export function roomStyle(look: BrandLook | null): CSSProperties & Record<string, string> {
  if (look === null || sameLook(look, STANDARD_LOOK)) {
    return {};
  }
  const palette = paletteOf(look);
  const { h, s } = toHsl(palette.rail);
  // As dark as the glass of the standard look, so white words read as well on it.
  const glass = toHex({ h, s: Math.min(s, 0.6), l: 0.07 });
  const { accentColor } = drawnLook(look);
  // Their own accent stays as it is. A dark main color in its place would be lost on the glass.
  const solid = accentColor === look.accentColor ? accentColor : readable(accentColor, glass);
  return {
    ...lessonColors(palette, 'dark'),
    '--solid': solid,
    '--on-solid': wordsOn(solid),
    '--tint': channels(glass),
  };
}
