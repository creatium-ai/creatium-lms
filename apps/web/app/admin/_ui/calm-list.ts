'use client';

import { styled } from '@mui/material/styles';
import { Table } from '@open-lms/maker-ui';
import { Card } from './parts';

const PHONE = 'sm';
/** A row of a phone's list, taller than the 44px a finger needs. */
const ROW = 60;

/** A table that lies on a card, with nothing of its own. A press on a row reaches its `Opener`. */
export const CalmTable = styled(Table)(({ theme }) => ({
  border: 0,
  borderRadius: 0,
  background: 'none',
  '& th': { background: 'none' },
  '& td': { whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' },
  '& td:first-of-type': { whiteSpace: 'normal' },
  '& tbody tr': { position: 'relative' },
  '& tbody tr:hover > td': {
    background: `color-mix(in srgb, ${theme.maker.scale.teal['700']} 3%, transparent)`,
  },
})) as typeof Table;

/** The name in a row. It is the row's one control, as large as the row. */
export const Opener = styled('button')(({ theme }) => ({
  ...theme.typography.label,
  padding: 0,
  border: 0,
  background: 'none',
  color: 'inherit',
  textAlign: 'left',
  overflowWrap: 'anywhere',
  cursor: 'pointer',
  '&::after': { content: '""', position: 'absolute', inset: 0, borderRadius: 12 },
  '&:focus-visible': { outline: 'none' },
  '&:focus-visible::after': {
    outline: `2px solid ${theme.maker.border.focused}`,
    outlineOffset: -2,
  },
}));

/** The last fact of a row, with the arrow that says the row opens. */
export const LastFact = styled('span')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: theme.maker.space.md,
  '& > svg': { flex: 'none', color: theme.maker.text.secondary },
}));

// Both are in the page and the width decides which is drawn, so a phone's first paint is right.
export const WideOnly = styled(Card)(({ theme }) => ({
  paddingInline: theme.maker.space.md,
  [theme.breakpoints.down(PHONE)]: { display: 'none' },
}));

export const NarrowOnly = styled(Card)(({ theme }) => ({
  display: 'none',
  overflowWrap: 'anywhere',
  [theme.breakpoints.down(PHONE)]: {
    display: 'block',
    // Over the card of the page it stands in.
    '&&&': { padding: '4px 20px' },
    '& li > *': { minHeight: ROW },
  },
}));
