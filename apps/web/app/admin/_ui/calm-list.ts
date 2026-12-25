'use client';

import { styled, type CSSObject, type Theme } from '@mui/material/styles';
import { Table } from '@open-lms/maker-ui';
import { Card, ShellLink } from './parts';

const PHONE = 'sm';
const COMPACT = '@container page (max-width: 719.95px)';
/** A row of a phone's list, taller than the 44px a finger needs. */
const ROW = 60;

/** A table that lies on a card, with nothing of its own. A press on a row reaches its `Opener`. */
export const CalmTable = styled(Table)(({ theme }) => ({
  border: 0,
  borderRadius: 0,
  background: 'none',
  '& th': { background: 'none' },
  '& td': { whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' },
  // The first cell with words wraps; a tick's cell stands above the row's own link.
  '& td:first-of-type, & td[data-control="select"] + td': { whiteSpace: 'normal' },
  '& td[data-control="select"]': { position: 'relative', zIndex: 1 },
  '& tbody tr': { position: 'relative' },
  '& tbody tr:hover > td': {
    background: `color-mix(in srgb, ${theme.maker.scale.teal['700']} 3%, transparent)`,
  },
  // One warm tint for a ticked row, under the pointer too.
  '& tbody tr[data-selected="true"] > td, & tbody tr[data-selected="true"]:hover > td': {
    background: theme.maker.surface.inset,
  },
})) as typeof Table;

/** The name in a row. It is the row's one control, as large as the row. */
const opener = ({ theme }: { theme: Theme }): CSSObject => ({
  ...theme.typography.label,
  padding: 0,
  border: 0,
  background: 'none',
  color: 'inherit',
  textDecoration: 'none',
  textAlign: 'left',
  overflowWrap: 'anywhere',
  cursor: 'pointer',
  '&::after': { content: '""', position: 'absolute', inset: 0, borderRadius: 12 },
  '&:focus-visible': { outline: 'none' },
  '&:focus-visible::after': {
    outline: `2px solid ${theme.maker.border.focused}`,
    outlineOffset: -2,
  },
});

export const Opener = styled('button')(opener);
export const OpenerLink = styled(ShellLink)(opener);

/** The last fact of a row, with the arrow that says the row opens. */
export const LastFact = styled('span')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: theme.maker.space.md,
  '& > svg': { flex: 'none', color: theme.maker.text.secondary },
}));

// Both are in the page and the width decides which is drawn, so a phone's first paint is right.
const wide = (theme: Theme, narrow: string): CSSObject => ({
  paddingInline: theme.maker.space.md,
  [narrow]: { display: 'none' },
});
const phone = (narrow: string): CSSObject => ({
  display: 'none',
  overflowWrap: 'anywhere',
  '&[aria-busy="true"]': { opacity: 0.55 },
  [narrow]: {
    display: 'block',
    // Over the card of the page it stands in.
    '&&&': { padding: '4px 20px' },
    '& li > *': { minHeight: ROW },
  },
});

export const WideOnly = styled(Card)(({ theme }) => wide(theme, theme.breakpoints.down(PHONE)));
export const NarrowOnly = styled(Card)(({ theme }) => phone(theme.breakpoints.down(PHONE)));

/** The same two inside a `ListStack`, by the room the menu leaves and not by the window. */
export const RoomyOnly = styled(Card)(({ theme }) => wide(theme, COMPACT));
export const CompactOnly = styled(Card)(phone(COMPACT));
