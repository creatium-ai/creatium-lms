import type { CSSObject, Theme } from '@mui/material/styles';
import { PAGE_COLORS, type PageColor } from '@open-lms/contracts';
import { makerTokens } from '@open-lms/maker-ui';
import { ownGround, ownWords } from '../_brand/lesson-colors';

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

const wordStyles: CSSObject = {
  '& [data-word-font="sans"]': { fontFamily: 'system-ui, sans-serif' },
  '& [data-word-font="serif"]': { fontFamily: 'Georgia, serif' },
  '& [data-word-font="mono"]': { fontFamily: 'ui-monospace, monospace' },
  '& [data-size="small"]:not(img)': { fontSize: '0.85em' },
  '& [data-size="large"]:not(img)': { fontSize: '1.25em' },
  '& [data-size="huge"]:not(img)': { fontSize: '1.6em', lineHeight: 1.3 },
};

/** How words with a color, a highlight or a size of their own look. */
export function wordMarks(theme: Theme): CSSObject {
  const dark = isDark(theme);
  const mode = dark ? 'dark' : 'light';
  // Use opaque colors here. A translucent highlight over a note would mix two tints.
  // Paper and Atlas give Maker a CSS variable. Only the frame knows its value.
  const teal = theme.maker.scale.teal['700'];
  const main = teal.startsWith('#') ? teal : makerTokens.teal['800'];
  const accent = theme.maker.scale.gold['400'];
  const gray = makerTokens.ink['600'];
  const link = `var(--lesson-main, ${ownWords(main)[mode]})`;
  const mainGround = { background: `var(--lesson-main-ground, ${ownGround(main)[mode]})` };
  const accentGround = { background: `var(--lesson-accent-ground, ${ownGround(accent)[mode]})` };
  const grayGround = { background: ownGround(gray)[mode] };
  return {
    '& a': { color: link, textDecoration: 'underline', textUnderlineOffset: 3 },
    '& [data-color="main"]': { color: link },
    '& [data-color="accent"]': { color: `var(--lesson-accent, ${ownWords(accent)[mode]})` },
    '& [data-color="gray"]': { color: ownWords(gray)[mode] },
    '& [data-color="own"]': { color: `var(--color-${mode})` },
    '& mark': { borderRadius: 3, padding: '0.08em 0.1em', color: 'inherit', background: 'none' },
    '& [data-cell="main"]': mainGround,
    '& [data-cell="accent"]': accentGround,
    '& [data-cell="gray"]': grayGround,
    '& [data-cell="own"]': { background: `var(--cell-${mode})` },
    '& mark[data-highlight="main"]': mainGround,
    '& mark[data-highlight="accent"]': accentGround,
    '& mark[data-highlight="gray"]': grayGround,
    '& mark[data-highlight="own"]': { background: `var(--highlight-${mode})` },
    ...wordStyles,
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
