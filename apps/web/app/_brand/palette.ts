import type { BrandLook } from '@open-lms/contracts';
import { INK, readable, toHex, toHsl, wordsOn } from './color';

/** The colors before an admin chooses any, and what the Brand page starts from. */
export const STANDARD_LOOK: BrandLook = { mainColor: '#10515A', accentColor: '#D9A73E' };

export const sameLook = (one: BrandLook, other: BrandLook): boolean =>
  one.mainColor === other.mainColor && one.accentColor === other.accentColor;

export const hasCompanyLook = (look: BrandLook | null): look is BrandLook =>
  look !== null && !sameLook(look, STANDARD_LOOK);

/** Leave 14% of the photo behind the words, even for a company with a bright yellow accent. */
export const COMPANY_VEIL = 'rgb(255 255 255 / 86%)';

/** Light enough to be told from the main color beside it. */
const OWN_TINT = 0.7;

/**
 * The look as it is drawn. A company that chose only a main color has our gold stored beside it.
 * Gold suits few of them, so a tint of their own color takes its place.
 */
export function drawnLook(look: BrandLook): BrandLook {
  const isOurs = sameLook(look, STANDARD_LOOK);
  const hasNoSecond = look.accentColor === STANDARD_LOOK.accentColor;
  if (!hasNoSecond || isOurs) {
    return look;
  }
  const { h, s, l } = toHsl(look.mainColor);
  return { ...look, accentColor: toHex({ h, s, l: Math.max(l, OWN_TINT) }) };
}

/** The few colors a look is made of. `recolor` works out every other one. */
export interface Palette {
  page: string;
  card: string;
  line: string;
  body: string;
  /** The menu. Light words sit on it. */
  rail: string;
  heading: string;
  action: string;
  onAction: string;
  /** Small labels. */
  accent: string;
}

/** Maker's own colors, as they are. */
const STANDARD: Palette = {
  page: '#FCF6EC',
  card: '#FDFBF7',
  line: '#E4DED2',
  body: INK,
  rail: '#10444B',
  heading: '#10515A',
  action: '#10515A',
  onAction: wordsOn('#10515A'),
  accent: '#7E5F2C',
};

const CARD = '#FFFFFF';
/** How light a large surface is: it has no more than a trace of the company's color. */
export const ALMOST_WHITE = 0.985;
/** The menu holds small pale words, so it is held to more than the usual 4.5. */
const RAIL_CONTRAST = 7;
/** Over the 4.5 that is asked for: words also sit on tints and light a little darker than the page. */
export const SMALL_WORDS = 5.7;

/**
 * The menu and buttons take the main color; small labels and the tint of the page take the accent.
 * A color too pale for its place is darkened there, so any two colors make a page that reads well.
 */
export function paletteOf(look: BrandLook): Palette {
  if (sameLook(look, STANDARD_LOOK)) {
    return STANDARD;
  }
  const { mainColor, accentColor } = drawnLook(look);
  const { h, s } = toHsl(accentColor);
  const page = toHex({ h, s: Math.min(s, 0.85), l: ALMOST_WHITE });
  const action = readable(mainColor, page, SMALL_WORDS);
  return {
    page,
    card: CARD,
    line: toHex({ h, s: Math.min(s, 0.45), l: 0.885 }),
    body: INK,
    rail: readable(mainColor, '#FFFFFF', RAIL_CONTRAST),
    heading: action,
    action,
    onAction: wordsOn(action),
    accent: readable(accentColor, page, SMALL_WORDS),
  };
}

/** The same accent tint in the editor and on learners' pages. */
export function accentLight(accent: string): string {
  const color = toHsl(accent);
  return toHex({ ...color, l: Math.max(color.l, 0.66) });
}
