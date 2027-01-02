import type { CSSObject, Theme } from '@mui/material/styles';

export const CORNER = 16;
/** Set by the learner's frame. The admin area has the brand's own tone. */
export const lead = (theme: Theme): string => `var(--teal, ${theme.maker.scale.teal['700']})`;

const maskOf = (paths: string): string =>
  `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${paths}"/></svg>`,
  )}") center / contain no-repeat`;
const BULB = maskOf(
  'M9 18h6M10 21h4M8.500 15c-1.700-1.200-2.500-2.900-2.500-5a6 6 0 0 1 12 0c0 2.100-.8 3.800-2.500 5z',
);
const DOWN = maskOf('M6 9l6 6 6-6');

/** The words in gold's own light tint, or in white's where a theme has no gold. */
const goldOf = (percent: number, theme: Theme): string =>
  `color-mix(in srgb, var(--gold, ${theme.maker.scale.gold['400']}) ${percent}%, transparent)`;

/** A box in gold's own light tint. */
export const note = (theme: Theme): CSSObject => ({
  position: 'relative',
  margin: '0 0 1em',
  paddingBlock: 16,
  paddingInline: '54px 20px',
  border: `1px solid ${goldOf(60, theme)}`,
  borderRadius: CORNER,
  background: goldOf(12, theme),
  // The bulb is only a sign. What it stands for is in the words.
  '&::before': {
    content: '""',
    position: 'absolute',
    insetInlineStart: 19,
    top: 19,
    width: 22,
    height: 22,
    background: lead(theme),
    mask: BULB,
  },
  '& > :last-child': { marginBottom: 0 },
});

const line = (theme: Theme): string => `1px solid var(--line, ${theme.maker.border.default})`;

// Keep both fades outside a table that fits. Only a scrollable table has an active timeline.
const phoneEdges: CSSObject = {
  '@supports (animation-timeline: scroll(self inline))': {
    '@keyframes lesson-table-edges': {
      from: { maskSize: 'calc(100% + 20px) 100%', maskPosition: 'right' },
      '8%, 92%': { maskSize: '100% 100%', maskPosition: 'center' },
      to: { maskSize: 'calc(100% + 20px) 100%', maskPosition: 'left' },
    },
    maskImage:
      'linear-gradient(to right, transparent, black 20px, black calc(100% - 20px), transparent)',
    maskSize: 'calc(100% + 40px) 100%',
    maskPosition: 'center',
    maskRepeat: 'no-repeat',
    animation: 'lesson-table-edges linear both',
    animationTimeline: 'scroll(self inline)',
    '&:dir(rtl)': { animationDirection: 'reverse' },
    '&:focus-visible': { maskImage: 'none' },
  },
};

/** A size in pixels, larger where the company chose large text for its lessons. */
export const sized = (pixels: number): string => `calc(${pixels}px * var(--lesson-scale, 1))`;

/** On a phone a wide table moves in itself, and the page stays where it is. */
export const table = (theme: Theme): CSSObject => ({
  margin: '0 0 1em',
  overflowX: 'auto',
  [theme.breakpoints.down('sm')]: phoneEdges,
  border: line(theme),
  borderRadius: CORNER,
  '&:focus-visible': { outline: `2px solid ${theme.maker.border.focused}`, outlineOffset: 2 },
  '& table': { width: '100%', borderCollapse: 'collapse', fontSize: sized(16), lineHeight: 1.45 },
  // With a width for each column the table can be narrower than the page, and so is its frame.
  '&:has(> table[style^="width"])': { width: 'fit-content', maxWidth: '100%' },
  // A column with a width keeps it, whatever is in it.
  '& table:has(col[style^="width"])': { tableLayout: 'fixed' },
  '& :is(td, th)': {
    boxSizing: 'border-box',
    minWidth: 96,
    padding: '11px 16px',
    borderBottom: line(theme),
    verticalAlign: 'top',
    textAlign: 'start',
    overflowWrap: 'break-word',
    [theme.breakpoints.down('sm')]: { padding: '10px 12px', fontSize: sized(15) },
  },
  '& :is(td, th) + :is(td, th)': { borderInlineStart: line(theme) },
  '& tr:last-child > *': { borderBottom: 0 },
  '& th': {
    fontWeight: 600,
    color: lead(theme),
  },
  // A color of its own comes before the color of a heading.
  '& th:not([data-cell])': { background: `color-mix(in srgb, ${lead(theme)} 8%, transparent)` },
  '& p': { margin: '0 0 0.4em' },
  '& p:last-child': { marginBottom: 0 },
});

export const chevron = (theme: Theme): CSSObject => ({
  content: '""',
  display: 'block',
  flex: 'none',
  width: 20,
  height: 20,
  marginInline: 'auto',
  background: lead(theme),
  mask: DOWN,
});

export const foldTitle = (theme: Theme): CSSObject => ({
  padding: '13px 20px',
  fontWeight: 500,
  color: lead(theme),
});

/** A box that is closed until its title is pressed. The browser does the opening. */
export const fold = (theme: Theme): CSSObject => ({
  margin: '0 0 10px',
  border: line(theme),
  borderRadius: CORNER,
  '& > summary': {
    ...foldTitle(theme),
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    borderRadius: CORNER,
    listStyle: 'none',
    cursor: 'pointer',
    '&::-webkit-details-marker': { display: 'none' },
    '&::after': { ...chevron(theme), marginInline: 0 },
    '&:focus-visible': { outline: `2px solid ${theme.maker.border.focused}`, outlineOffset: 2 },
  },
  '&[open] > summary::after': { transform: 'rotate(180deg)' },
  '& :is([data-fold], [data-type="detailsContent"])': {
    padding: '0 20px 14px',
    '& > :last-child': { marginBottom: 0 },
  },
});
