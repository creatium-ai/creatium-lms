'use client';

import { styled, type CSSObject, type Theme } from '@mui/material/styles';
import { Card, PageStack, ShellLink } from './parts';
import { phoneTall } from './touch';

const CORNER = { button: 10, track: 12, tab: 9 } as const;
/** Room for a row's name and value to read as one line. */
const COLUMN = 880;
const NARROWEST = '@media (max-width: 359.95px)';

/** One column in the middle of a wide screen, with small corners on the buttons and the tabs. */
export const SettingsStack = styled(PageStack)(({ theme }) => ({
  width: '100%',
  maxWidth: COLUMN,
  marginInline: 'auto',
  gap: 28,
  [theme.breakpoints.down('sm')]: { gap: 20 },
  '&[data-wide]': { maxWidth: 'none' },
  // `&&`: over the pill a phone gives the buttons beside a heading.
  '&& button[data-variant]': { borderRadius: CORNER.button },
  '& [role="tablist"]': { borderRadius: CORNER.track },
  '& [role="tablist"] > [role="tab"]': {
    ...phoneTall(theme),
    borderRadius: CORNER.tab,
    [theme.breakpoints.up('sm')]: { height: 40, paddingInline: 22, fontSize: 15 },
    [theme.breakpoints.down('sm')]: {
      height: theme.maker.controlHeight.lg,
      paddingInline: 10,
      '&[aria-selected="true"]': { paddingInline: 10 },
    },
    [NARROWEST]: {
      paddingInline: 6,
      fontSize: 13,
      '&[aria-selected="true"]': { paddingInline: 6 },
    },
  },
}));

/** The way back from an opened page to the tab that lists it. */
export const Back = styled(ShellLink)(({ theme }) => ({
  ...theme.typography.label,
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  minHeight: 44,
  marginBlock: '-12px -16px',
  marginInlineStart: -5,
  paddingInlineEnd: 8,
  borderRadius: CORNER.button,
  color: theme.maker.scale.teal['700'],
  textDecoration: 'none',
  '& svg': { transition: 'transform 150ms' },
  '&:hover svg': { transform: 'translateX(-3px)' },
  '&:focus-visible': { outline: `2px solid ${theme.maker.border.focused}`, outlineOffset: 2 },
  '@media (prefers-reduced-motion: reduce)': { '& svg': { transition: 'none' } },
}));

/** What a row does when it is pointed at, pressed or reached by the keyboard. */
export const rowStates = ({ maker }: Theme): CSSObject => {
  const wash = (part: number) =>
    `color-mix(in srgb, ${maker.scale.gold['100']} ${part}%, transparent)`;
  return {
    transition: 'background-color 150ms',
    '@media (hover: hover)': { '&:hover': { backgroundColor: wash(42) } },
    '&:active': { backgroundColor: wash(75) },
    '&:focus-visible': { outline: `2px solid ${maker.border.focused}`, outlineOffset: -2 },
    '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
  };
};

/** The room around the rows of a card, and inside each of them. */
export const ROW = {
  pad: 8,
  side: 22,
  height: 84,
  corner: 14,
  phone: { side: 12, height: 66, corner: 12 },
} as const;

/** One card of rows, a line between them that stops short of its edges. */
export const rowCard = (theme: Theme): CSSObject => ({
  '--row-side': `${ROW.side}px`,
  padding: `${ROW.pad}px`,
  overflow: 'visible',
  '& > *': { position: 'relative' },
  '& > * + *': { marginTop: 9 },
  '& > * + *::before': {
    content: '""',
    position: 'absolute',
    top: -5,
    insetInline: 'var(--row-side)',
    borderTop: `1px solid ${theme.maker.border.default}`,
  },
  [theme.breakpoints.down('sm')]: { '--row-side': `${ROW.phone.side}px` },
});

/** One row: its icon, its name, its value and an arrow. */
export const rowLine = (theme: Theme): CSSObject => ({
  display: 'flex',
  alignItems: 'center',
  gap: 20,
  boxSizing: 'border-box',
  width: '100%',
  minHeight: ROW.height,
  padding: '10px var(--row-side)',
  borderRadius: ROW.corner,
  color: theme.maker.scale.teal['700'],
  [theme.breakpoints.down('sm')]: {
    gap: 14,
    minHeight: ROW.phone.height,
    borderRadius: ROW.phone.corner,
  },
});

export const Rows = styled(Card)<{ component: 'ul' }>(({ theme }) => ({
  margin: 0,
  listStyle: 'none',
  ...rowCard(theme),
}));

export const RowLink = styled(ShellLink)(({ theme }) => ({
  ...rowLine(theme),
  ...rowStates(theme),
  textDecoration: 'none',
}));

export const RowTile = styled('span')(({ theme }) => ({
  display: 'grid',
  flex: 'none',
  placeItems: 'center',
  width: 48,
  height: 48,
  borderRadius: 14,
  background: theme.maker.scale.gold['100'],
  color: theme.maker.scale.teal['700'],
  [theme.breakpoints.down('sm')]: { width: 42, height: 42, borderRadius: 12 },
}));

/** The name and its value: on one line, or one under the other on the narrowest phones. */
export const RowWords = styled('span')({
  display: 'flex',
  flex: '1 1 0',
  alignItems: 'baseline',
  gap: '2px 16px',
  minWidth: 0,
  [NARROWEST]: { display: 'grid' },
});

export const RowName = styled('span')(({ theme }) => ({
  ...theme.typography.sectionHeader,
  flex: '1 1 auto',
  minWidth: 0,
  letterSpacing: '-0.015em',
  [theme.breakpoints.down('sm')]: { fontSize: 17 },
}));

/** How the thing stands. A long company name ends in dots before it squeezes the row's name. */
export const RowValue = styled('span')(({ theme }) => ({
  ...theme.typography.body,
  flex: '0 1 auto',
  minWidth: 0,
  overflow: 'hidden',
  color: theme.maker.text.secondary,
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  [theme.breakpoints.down('sm')]: { fontSize: 14 },
}));

/** Holds a value's place while it is being read. */
export const RowWait = styled('span')(({ theme }) => ({
  display: 'block',
  width: 72,
  height: 10,
  borderRadius: 5,
  background: theme.maker.border.default,
}));

export const RowArrow = styled('span')({
  display: 'grid',
  flex: 'none',
  transition: 'transform 150ms',
  '@media (hover: hover)': { 'a:hover > &': { transform: 'translateX(3px)' } },
  '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
});
