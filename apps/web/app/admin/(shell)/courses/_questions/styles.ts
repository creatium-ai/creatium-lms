'use client';

import { styled } from '@mui/material/styles';

export const Options = styled('fieldset')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.sm,
  margin: 0,
  padding: 0,
  border: 0,
  minWidth: 0,
}));

/** The tick, the words, and the way to take the answer out. */
export const OptionRow = styled('div')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: theme.maker.space.sm,
  minWidth: 0,
}));

export const Grow = styled('div')({ flex: '1 1 auto', minWidth: 0 });

export const Add = styled('div')({ display: 'flex' });

export const Problem = styled('p')(({ theme }) => ({
  ...theme.typography.bodySm,
  margin: 0,
  color: theme.maker.status.error.fg,
}));

export const List = styled('ul')(({ theme }) => ({
  margin: 0,
  padding: 0,
  listStyle: 'none',
  '& > li': {
    display: 'flex',
    alignItems: 'center',
    gap: theme.maker.space.md,
    padding: theme.maker.space.md,
    minWidth: 0,
  },
  '& > li + li': { borderTop: `1px solid ${theme.maker.border.default}` },
  '&[aria-busy="true"]': { opacity: 0.55 },
}));

/** The words of the question, which can be many, and under them what it is. */
export const Words = styled('div')(({ theme }) => ({
  flex: '1 1 auto',
  minWidth: 0,
  overflowWrap: 'anywhere',
  '& h2': { ...theme.typography.label, margin: 0, whiteSpace: 'pre-line' },
  '& p': {
    ...theme.typography.bodySm,
    margin: 0,
    color: theme.maker.text.secondary,
  },
}));
