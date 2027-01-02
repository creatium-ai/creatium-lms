'use client';

import { styled, type Theme } from '@mui/material/styles';
import { ShellLink } from '../../admin/_ui/parts';
import {
  BELOW_TABLET,
  besidePlayer,
  FROM_TABLET,
  GLASS,
  More as OutlineMore,
} from './Outline.styles';
import { GLASS_EDGE, ON_TEAL, TEAL } from './tones';

const ROUND = 32;
const BOX = 44;
const PHONE_RING = 24;
const CENTER = 'center';
// Where the sheet is narrow: beside a player on a small screen, and on a phone.
const COMPACT = '@media (width < 1200px)';
const COMPACT_BOX = 36;
const NAME = { fontWeight: 500, letterSpacing: '-0.015em' };
const SMALL = {
  fontSize: 14,
  fontWeight: 'var(--words-weight, 400)',
  lineHeight: '20px',
  letterSpacing: 0,
};

const focusRing = (theme: Theme) => ({
  outline: `2px solid ${theme.maker.border.focused}`,
  outlineOffset: -2,
});

const line = {
  boxSizing: 'border-box' as const,
  display: 'flex',
  alignItems: CENTER,
  gap: 14,
  width: '100%',
  minHeight: 60,
  padding: '8px 10px',
  borderRadius: 18,
  [COMPACT]: { gap: 10 },
};

/** Beside the player, or under its title where there is no room beside it. */
export const Sheet = styled('nav')(({ theme }) => ({
  boxSizing: 'border-box',
  minWidth: 0,
  ...GLASS,
  borderRadius: 18,
  [FROM_TABLET]: { padding: '26px 18px 14px', borderRadius: 32 },
  ...besidePlayer(theme),
}));

export const Head = styled('div')(({ theme }) => ({
  position: 'relative',
  display: 'flex',
  alignItems: CENTER,
  gap: theme.maker.space.md,
  padding: '0 10px 14px',
  '& > div': { flex: 1, minWidth: 0 },
  '& h2': {
    margin: 0,
    fontSize: 20,
    fontWeight: 500,
    lineHeight: '26px',
    letterSpacing: '-0.03em',
    color: TEAL,
  },
  '& p': {
    ...theme.typography.body,
    margin: '2px 0 0',
    color: theme.maker.text.secondary,
    fontVariantNumeric: 'tabular-nums',
  },
  // One line, with the arrow at its end.
  [BELOW_TABLET]: {
    minHeight: 56,
    gap: 12,
    padding: '0 44px 0 16px',
    '& > div': { display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '0 10px' },
    '& h2': { fontSize: 16, lineHeight: '22px', letterSpacing: '-0.015em' },
    '& p': { ...theme.typography.bodySm, margin: 0 },
    '& > svg': { order: -1, width: PHONE_RING, height: PHONE_RING },
  },
}));

export const More = OutlineMore;

export const Lessons = styled('div')({
  '& > section + section': { borderTop: GLASS_EDGE },
  [BELOW_TABLET]: { padding: '0 6px 8px', '&[data-open="false"]': { display: 'none' } },
});

export const Rows = styled('ul')({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr)',
  gap: 2,
  margin: 0,
  padding: '0 0 10px',
  listStyle: 'none',
  '&[hidden]': { display: 'none' },
});

/** What the author wrote between two lessons: text and thin lines, nothing to press. */
export const BetweenLessons = styled('li')(({ theme }) => ({
  ...SMALL,
  margin: '6px 10px',
  padding: '12px 0',
  color: theme.maker.text.secondary,
  borderBlock: '1px solid var(--line)',
  whiteSpace: 'pre-line',
  overflowWrap: 'anywhere',
}));

/** The name of a module, which opens and closes its list, and how many of its lessons are done. */
export const ModuleTitle = styled('h3')(({ theme }) => ({
  margin: 0,
  fontSize: 16,
  ...NAME,
  color: TEAL,
  '& > *': line,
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
  '& button > svg': { flex: 'none', width: 20, color: theme.maker.text.secondary },
  '& [aria-expanded="true"] > svg': { rotate: '180deg' },
}));

/** Where the lesson on screen is in the list. */
const HERE = { background: 'color-mix(in srgb, var(--gold-tint) 60%, transparent)' };

/** The room of a row that is not a link yet, while the page loads. */
export const RowBox = styled('div')(line);

export const Row = styled(ShellLink)(({ theme }) => ({
  ...line,
  color: TEAL,
  textDecoration: 'none',
  '&:hover': { background: 'var(--hover)' },
  '&[aria-current]': HERE,
  '&:focus-visible': { ...focusRing(theme), outlineOffset: 2 },
}));

/** A lesson that is still locked: the same room as a link, without being one. */
export const Waiting = styled('div')(({ theme }) => ({
  ...line,
  color: theme.maker.text.secondary,
  '&[aria-current]': HERE,
}));

/** The place of a module, or a check once all of it is done. */
export const Number = styled('span')({
  display: 'grid',
  flex: 'none',
  placeItems: CENTER,
  width: ROUND,
  height: ROUND,
  fontSize: 14,
  fontWeight: 600,
  letterSpacing: 0,
  color: TEAL,
  background: 'var(--gold-tint)',
  borderRadius: '50%',
  '&[data-done="true"]': { color: ON_TEAL, background: TEAL },
});

/** The icon of what a lesson is. */
export const KindBox = styled('span')({
  display: 'grid',
  flex: 'none',
  placeItems: CENTER,
  width: BOX,
  height: BOX,
  color: TEAL,
  background: 'var(--gold-tint)',
  borderRadius: 14,
  [COMPACT]: { width: COMPACT_BOX, height: COMPACT_BOX, borderRadius: 12 },
});

export const Words = styled('span')({ flex: 1, minWidth: 0 });

export const Name = styled('span')({
  flex: 1,
  minWidth: 0,
  fontSize: 16,
  lineHeight: '22px',
  ...NAME,
  overflowWrap: 'anywhere',
  '@media (width < 360px)': { fontSize: 15 },
});

/** What a lesson is and how long it takes. */
export const Facts = styled('small')(({ theme }) => ({
  ...SMALL,
  display: 'block',
  color: theme.maker.text.secondary,
}));

/** The few words at the end of a line: a count or a percent. */
export const Aside = styled('small')(({ theme }) => ({
  ...SMALL,
  flex: 'none',
  maxWidth: '45%',
  textAlign: 'end',
  color: theme.maker.text.secondary,
  fontVariantNumeric: 'tabular-nums',
  '[aria-current] > &': { fontWeight: 500, color: TEAL },
}));

export const Tick = styled('span')({ display: 'grid', flex: 'none', color: TEAL });
