'use client';

import { styled, type Theme } from '@mui/material/styles';
import { ShellLink } from '../../admin/_ui/parts';
import { BELOW_TABLET, besidePlayer, FROM_TABLET, GLASS } from './Outline.styles';
import { GOLD, ON_GOLD, ON_TEAL, TEAL, tealAt } from './tones';

const CENTER = 'center';
const SOFT = 'var(--ink-soft)';
const LINE = '1px solid var(--line)';
const SMALL = { fontSize: 13, fontWeight: 400, lineHeight: '18px', letterSpacing: 0 };

const focusRing = (theme: Theme) => ({
  outline: `2px solid ${theme.maker.border.focused}`,
  outlineOffset: -2,
});

const line = {
  boxSizing: 'border-box' as const,
  display: 'flex',
  alignItems: CENTER,
  gap: 12,
  width: '100%',
  borderRadius: 12,
};
const lesson = { ...line, minHeight: 56, padding: '8px 14px 8px 12px' };

/** Beside the player, or under its title where there is no room beside it. */
export const Sheet = styled('nav')(({ theme }) => ({
  boxSizing: 'border-box',
  minWidth: 0,
  padding: 8,
  borderRadius: 'var(--stage-corner)',
  ...GLASS,
  [FROM_TABLET]: { padding: 10 },
  ...besidePlayer(theme),
}));

/** The course and how far it is, on the main color. */
export const Head = styled('div')({
  display: 'flex',
  alignItems: CENTER,
  justifyContent: 'space-between',
  gap: 16,
  padding: 22,
  color: ON_TEAL,
  background: `linear-gradient(var(--teal-mid), ${TEAL})`,
  borderRadius: 16,
  '& > div': { flex: 1, minWidth: 0, overflowWrap: 'anywhere' },
  '& h2': {
    margin: 0,
    fontSize: 18,
    fontWeight: 500,
    lineHeight: '24px',
    letterSpacing: '-0.02em',
  },
  '& p': {
    margin: '4px 0 0',
    fontSize: 13,
    lineHeight: '18px',
    color: `color-mix(in srgb, ${ON_TEAL} 80%, transparent)`,
    fontVariantNumeric: 'tabular-nums',
  },
  [BELOW_TABLET]: {
    padding: 18,
    borderRadius: 14,
    '& h2': { fontSize: 17, lineHeight: '23px' },
  },
});

export const Lessons = styled('div')({
  marginTop: 4,
  '& > section': { padding: '6px 0' },
  '& > section + section': { borderTop: LINE },
  '& > ul': { paddingTop: 4 },
});

export const Rows = styled('ul')({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr)',
  margin: 0,
  padding: '0 0 6px',
  listStyle: 'none',
  '&[hidden]': { display: 'none' },
});

/** The name of a module, which opens and closes its list, and how many of its lessons are done. */
export const ModuleTitle = styled('h3')(({ theme }) => ({
  margin: 0,
  fontSize: 15,
  fontWeight: 500,
  lineHeight: '20px',
  letterSpacing: '-0.01em',
  color: TEAL,
  '& > *': { ...line, minHeight: 52, padding: '8px 14px' },
  '& button': {
    font: 'inherit',
    letterSpacing: 'inherit',
    color: 'inherit',
    textAlign: 'start',
    cursor: 'pointer',
    background: 'none',
    border: 0,
  },
  '& button:hover': { background: 'var(--hover)' },
  '& button:focus-visible': focusRing(theme),
  '& button > svg': { flex: 'none', marginInlineStart: -4, color: SOFT },
  '& [aria-expanded="true"] > svg': { rotate: '180deg' },
}));

/** The room of a row that is not a link yet, while the page loads. */
export const RowBox = styled('div')(lesson);

export const Row = styled(ShellLink)(({ theme }) => ({
  ...lesson,
  color: 'var(--ink)',
  textDecoration: 'none',
  '&:hover': { background: 'var(--hover)' },
  '&[aria-current]': {
    fontWeight: 500,
    color: TEAL,
    background: `color-mix(in srgb, ${GOLD} 38%, transparent)`,
  },
  '&:focus-visible': focusRing(theme),
}));

/** The place of a module, or a check once all of it is done. */
export const Number = styled('span')({
  display: 'grid',
  flex: 'none',
  placeItems: CENTER,
  width: 24,
  height: 24,
  fontSize: 12,
  fontWeight: 600,
  letterSpacing: 0,
  color: ON_GOLD,
  background: GOLD,
  borderRadius: 7,
  '&[data-done="true"]': { color: ON_TEAL, background: TEAL },
});

/** The icon of what a lesson is. */
export const KindBox = styled('span')({
  display: 'grid',
  flex: 'none',
  placeItems: CENTER,
  width: 32,
  height: 32,
  color: TEAL,
  background: tealAt(7),
  borderRadius: 9,
  '[aria-current] > &': { color: ON_GOLD, background: GOLD },
});

export const Words = styled('span')({ flex: 1, minWidth: 0 });

export const Name = styled('span')({ flex: 1, minWidth: 0, overflowWrap: 'anywhere' });

/** What a lesson is called, on a line of the list. */
export const LessonName = styled(Name)({ display: 'block', fontSize: 14, lineHeight: '20px' });

/** What a lesson is and how long it takes. */
export const Facts = styled('small')({
  display: 'block',
  fontSize: 12,
  lineHeight: '16px',
  color: SOFT,
});

/** The few words at the end of a line: a count or a percent. */
export const Aside = styled('small')({
  ...SMALL,
  flex: 'none',
  maxWidth: '45%',
  textAlign: 'end',
  color: SOFT,
  fontVariantNumeric: 'tabular-nums',
  'a > &': { fontWeight: 500, color: TEAL },
});
