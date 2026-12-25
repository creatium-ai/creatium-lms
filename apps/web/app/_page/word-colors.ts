import type { CSSObject, Theme } from '@mui/material/styles';
import { PAGE_COLORS, type PageColor } from '@open-lms/contracts';
import { contrastRatio } from '@open-lms/maker-ui/colors';
import { readable, toHex, toHsl } from '../_brand/color';
import { lead } from './part-styles';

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

const isNamed = (color: PageColor): boolean => PAGE_COLORS.some((name) => name === color);

/** What says in the page which color its words, or what is under them, have. */
export function colored(kind: 'color' | 'highlight' | 'cell', color: PageColor) {
  if (isNamed(color)) {
    return { [`data-${kind}`]: color };
  }
  const own = kind === 'color' ? ownWords(color) : ownGround(color);
  return {
    [`data-${kind}`]: 'own',
    style: { [`--${kind}-light`]: own.light, [`--${kind}-dark`]: own.dark },
  };
}

/** Only a dark theme writes in white. */
const isDark = ({ maker }: Theme): boolean => maker.text.primary.toLowerCase() === '#ffffff';

const tint = (color: string, percent: number): string =>
  `color-mix(in srgb, ${color} ${percent}%, transparent)`;

const cells = (theme: Theme, mode: 'light' | 'dark'): CSSObject => ({
  '& [data-cell="main"]': { background: tint(lead(theme), 12) },
  '& [data-cell="accent"]': {
    background: tint(`var(--gold, ${theme.maker.scale.gold['400']})`, 24),
  },
  '& [data-cell="gray"]': { background: tint(theme.maker.text.secondary, 12) },
  '& [data-cell="own"]': { background: `var(--cell-${mode})` },
});

/** How words with a color, a highlight or a size of their own look. */
export function wordMarks(theme: Theme): CSSObject {
  const dark = isDark(theme);
  const gold = `var(--gold, ${theme.maker.scale.gold['400']})`;
  const goldWords = dark
    ? theme.maker.scale.gold['400']
    : `color-mix(in srgb, var(--number, ${theme.maker.scale.gold['700']}) 80%, #000)`;
  const mode = dark ? 'dark' : 'light';
  return {
    '& [data-color="main"]': { color: lead(theme) },
    '& [data-color="accent"]': { color: goldWords },
    '& [data-color="gray"]': { color: theme.maker.text.secondary },
    '& [data-color="own"]': { color: `var(--color-${mode})` },
    '& mark': { borderRadius: 3, padding: '0.08em 0.1em', color: 'inherit', background: 'none' },
    ...cells(theme, mode),
    '& mark[data-highlight="main"]': { background: tint(lead(theme), 14) },
    '& mark[data-highlight="accent"]': { background: tint(gold, 30) },
    '& mark[data-highlight="gray"]': { background: tint(theme.maker.text.secondary, 16) },
    '& mark[data-highlight="own"]': { background: `var(--highlight-${mode})` },
    '& [data-size="small"]:not(img)': { fontSize: '0.85em' },
    '& [data-size="large"]:not(img)': { fontSize: '1.25em' },
    '& [data-size="huge"]:not(img)': { fontSize: '1.6em', lineHeight: 1.3 },
    '& :is(sub, sup)': { fontSize: '0.75em', lineHeight: 0 },
    '& code': {
      padding: '0.12em 0.35em',
      borderRadius: 5,
      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
      fontSize: '0.88em',
      background: tint(theme.maker.text.primary, 8),
    },
  };
}
