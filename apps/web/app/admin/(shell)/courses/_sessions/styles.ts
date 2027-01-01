'use client';

import { styled } from '@mui/material/styles';

export const Stack = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.lg,
  minWidth: 0,
  '& > :empty': { display: 'none' },
}));

/** One lesson and its dates. */
export const Lesson = styled('section')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.sm,
  minWidth: 0,
}));

export const Head = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: theme.maker.space.sm,
  '& h3': {
    ...theme.typography.label,
    flex: '1 1 160px',
    minWidth: 0,
    margin: 0,
    overflowWrap: 'anywhere',
    color: theme.maker.text.primary,
  },
}));

export const Quiet = styled('p')(({ theme }) => ({
  ...theme.typography.body,
  margin: 0,
  color: theme.maker.text.secondary,
}));

/** The way into the meeting room, and under it why it did not open. */
export const Door = styled('div')(({ theme }) => ({
  ...theme.typography.body,
  color: theme.maker.text.secondary,
  '& p': { margin: 0 },
}));

/** Under a name. */
export const Hint = styled('small')(({ theme }) => ({
  ...theme.typography.bodySm,
  display: 'block',
  color: theme.maker.text.secondary,
}));

export const Past = styled('details')(({ theme }) => ({
  minWidth: 0,
  '& > summary': {
    ...theme.typography.body,
    display: 'flex',
    alignItems: 'center',
    minHeight: 44,
    color: theme.maker.text.secondary,
    cursor: 'pointer',
  },
}));

/** Two fields beside each other where there is room. */
export const Pair = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
  gap: theme.maker.space.md,
  [theme.breakpoints.down('sm')]: { gridTemplateColumns: 'minmax(0, 1fr)' },
}));

export const People = styled('ul')({
  display: 'grid',
  minWidth: 0,
  margin: 0,
  padding: 0,
  listStyle: 'none',
});

export const Person = styled('li')(({ theme }) => ({
  ...theme.typography.body,
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr) 160px',
  alignItems: 'center',
  gap: theme.maker.space.md,
  minHeight: 56,
  borderBottom: `1px solid ${theme.maker.border.default}`,
  overflowWrap: 'anywhere',
  '& > :last-child': { justifySelf: 'end' },
  '& > [data-field]': { width: '100%' },
  [theme.breakpoints.down('sm')]: { gridTemplateColumns: 'minmax(0, 1fr) 140px' },
}));
