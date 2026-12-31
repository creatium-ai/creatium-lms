import type { BrandLook } from '@open-lms/contracts';
import type { CSSProperties } from 'react';
import { readable, toHex, toHsl, wordsOn } from './color';
import { lessonColors } from './lesson-colors';
import { ALMOST_WHITE, COMPANY_VEIL, drawnLook, hasCompanyLook, paletteOf } from './palette';

/** What a filled shape needs to be seen on teal, such as the button on the current module. */
const SHAPE_ON_TEAL = 3;
/** A progress bar is seen on paper from here on. The design's own gold has as much. */
const SHAPE_ON_PAPER = 1.55;
/** Below this a color is a gray. Made light enough for the main color, it would look switched off. */
const GRAY = 0.3;
/** How light a tint of the main color is on the main color itself. */
const PALE = 0.87;

/** What is under the pointer: paler than a tint, and still seen on an almost white card. */
const UNDER_POINTER = 0.945;

/** On a card in the main color, on a phone: a white button in place of a gray, and a white ring. */
function goOn(goldOnTeal: string): Record<string, string> {
  const { s, l } = toHsl(goldOnTeal);
  if (s >= GRAY) {
    return {};
  }
  const ring = { '--done-on-teal': '#FFFFFF' };
  // A black button still looks like a button; a gray one looks switched off.
  return l > 0.4
    ? { ...ring, '--go-on-teal': '#FFFFFF', '--on-go-on-teal': wordsOn('#FFFFFF') }
    : ring;
}

/** Large cards, and the glass of the smaller ones. Buttons, progress and circles have the tint. */
function surfacesOf({ h, s }: { h: number; s: number }): Record<string, string> {
  const surface = toHex({ h, s: Math.min(s, 0.15), l: ALMOST_WHITE });
  const hover = toHex({ h, s: Math.min(s, 0.7), l: UNDER_POINTER });
  return {
    '--surface': surface,
    '--white': '#FFFFFF',
    '--veil': COMPANY_VEIL,
    '--surface-hover': hover,
    '--warm': surface,
    '--glass': 'rgb(255 255 255 / 72%)',
    '--glass-solid': surface,
    '--glass-edge': toHex({ h, s: Math.min(s, 0.45), l: 0.885 }),
    '--hover': hover,
  };
}

/**
 * What a look changes on the learner screens, as CSS variables: the main color takes the place of
 * teal, the accent that of gold. A color too pale or too dark for its place is moved only as far as
 * it must. The standard look sets nothing, so a learner theme keeps its own.
 */
export function learnerStyle(look: BrandLook | null): CSSProperties & Record<string, string> {
  if (!hasCompanyLook(look)) {
    return {};
  }
  const { accentColor } = drawnLook(look);
  const palette = paletteOf(look);
  const { rail, accent, page } = palette;
  const { h, s, l } = toHsl(rail);
  const gold = readable(accentColor, page, SHAPE_ON_PAPER);
  const hue = toHsl(accentColor);
  const cream = toHex({ h: hue.h, s: Math.min(hue.s, 0.7), l: 0.91 });
  // Also the words of small buttons, so it must read on the darkest of the papers.
  const tealMid = readable(toHex({ h, s, l: Math.min(l + 0.06, 0.4) }), cream);
  const isOwnTint = accentColor !== look.accentColor;
  const onTeal = isOwnTint ? toHex({ ...hue, l: PALE }) : accentColor;
  const goldOnTeal = readable(onTeal, tealMid, SHAPE_ON_TEAL);
  return {
    '--teal': rail,
    '--teal-mid': tealMid,
    '--on-teal': '#FFFFFF',
    '--gold': gold,
    '--gold-soft': gold,
    '--on-gold': wordsOn(gold),
    '--gold-on-teal': goldOnTeal,
    '--on-gold-on-teal': wordsOn(goldOnTeal),
    '--ring-on-teal': goldOnTeal,
    ...goOn(goldOnTeal),
    '--number': readable(accent, cream),
    '--paper': page,
    '--cream': cream,
    '--gold-tint': cream,
    ...surfacesOf(hue),
    ...lessonColors(palette, 'light'),
  };
}
