import type { BrandLook } from '@open-lms/contracts';
import type { CSSProperties } from 'react';
import { toHex, toHsl, wordsOn } from '../../../_brand/color';
import { paletteOf, sameLook, STANDARD_LOOK } from '../../../_brand/palette';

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
  const { h, s } = toHsl(paletteOf(look).rail);
  return {
    '--solid': look.accentColor,
    '--on-solid': wordsOn(look.accentColor),
    // As dark as the glass of the standard look, so white words read as well on it.
    '--tint': channels(toHex({ h, s: Math.min(s, 0.6), l: 0.07 })),
  };
}
