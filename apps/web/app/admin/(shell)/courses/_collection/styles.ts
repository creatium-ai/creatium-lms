'use client';

import { styled } from '@mui/material/styles';

const ONE_COLUMN = 'minmax(0, 1fr)';

export const Fields = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: ONE_COLUMN,
  gap: theme.maker.space.lg,
  minWidth: 0,
  '& > button': { justifySelf: 'start' },
}));

export const Heading = styled('h3')(({ theme }) => ({ ...theme.typography.label, margin: 0 }));

/** One field of the form, with a line over it. */
export const Field = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: ONE_COLUMN,
  gap: theme.maker.space.md,
  minWidth: 0,
  paddingTop: theme.maker.space.md,
  borderTop: `1px solid ${theme.maker.border.default}`,
}));

export const Pair = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr) 160px',
  gap: theme.maker.space.md,
  alignItems: 'start',
  minWidth: 0,
  [theme.breakpoints.down('sm')]: { gridTemplateColumns: ONE_COLUMN },
}));

export const Row = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: theme.maker.space.sm,
  '& > :first-of-type': { flex: '1 1 auto', minWidth: 0, overflowWrap: 'anywhere' },
}));

export const Note = styled('p')(({ theme }) => ({
  ...theme.typography.bodySm,
  margin: 0,
  color: theme.maker.text.secondary,
}));
