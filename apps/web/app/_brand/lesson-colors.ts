import { contrastRatio } from '@open-lms/maker-ui/colors';
import { readable, toHex, toHsl } from './color';
import { accentLight, type Palette } from './palette';

/** The darkest paper and the lightest night that words of a page are on. */
export const PAPER = '#F3EDE2';
export const NIGHT = '#26221F';
const WHITE = '#FFFFFF';
/** More than is asked for, so that words still read on a highlight. */
const OWN_WORDS = 6.5;

/** As light or as dark as it must be for the words over it to be read. */
function under(color: string, isDark: boolean): string {
  const { h, s, l: start } = toHsl(color);
  const isRight = (now: string): boolean =>
    isDark ? contrastRatio(now, WHITE) >= 11 : contrastRatio(now, WHITE) <= 1.35;
  let l = start;
  let now = color;
  while (!isRight(now) && l >= 0 && l <= 1) {
    l += isDark ? -0.01 : 0.01;
    now = toHex({ h, s, l: Math.min(Math.max(l, 0), 1) });
  }
  return now;
}

/** An author's own color, for a light theme and for a dark one. */
export const ownWords = (color: string) => ({
  light: readable(color, PAPER, OWN_WORDS),
  dark: readable(color, NIGHT, OWN_WORDS),
});
export const ownGround = (color: string) => ({
  light: under(color, false),
  dark: under(color, true),
});

/** Learner themes get their brand from the frame, not Maker's fixed theme. */
export function lessonColors({ heading, accent }: Palette, mode: 'light' | 'dark') {
  const second = accentLight(accent);
  return {
    '--lesson-main': ownWords(heading)[mode],
    '--lesson-accent': ownWords(second)[mode],
    '--lesson-main-ground': ownGround(heading)[mode],
    '--lesson-accent-ground': ownGround(second)[mode],
  };
}
