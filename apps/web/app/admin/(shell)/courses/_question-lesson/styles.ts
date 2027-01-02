'use client';

import { styled } from '@mui/material/styles';

export const Fields = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.lg,
  minWidth: 0,
}));

export const Group = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.sm,
  minWidth: 0,
}));

/** Two short fields next to each other, or under each other on a phone. */
export const Pair = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
  alignItems: 'start',
  gap: theme.maker.space.md,
  [theme.breakpoints.down('sm')]: { gridTemplateColumns: 'minmax(0, 1fr)' },
}));

/** The bank can be long, so only this scrolls. */
export const List = styled('ul')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.sm,
  maxHeight: 260,
  margin: 0,
  padding: theme.maker.space.xs,
  overflowY: 'auto',
  listStyle: 'none',
  '& > li': {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.maker.space.sm,
    minWidth: 0,
    overflowWrap: 'anywhere',
  },
  '&[aria-busy="true"]': { opacity: 0.55 },
}));

export const Note = styled('p')(({ theme }) => ({
  ...theme.typography.bodySm,
  margin: 0,
  color: theme.maker.text.secondary,
}));

export const Problem = styled(Note)(({ theme }) => ({ color: theme.maker.status.error.fg }));
