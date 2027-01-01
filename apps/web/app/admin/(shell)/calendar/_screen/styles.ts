'use client';

import { styled } from '@mui/material/styles';

/** Two fields beside each other where there is room. */
export const Pair = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
  gap: theme.maker.space.md,
  [theme.breakpoints.down('sm')]: { gridTemplateColumns: 'minmax(0, 1fr)' },
}));

export const Link = styled('a')(({ theme }) => ({
  color: theme.maker.text.link,
  textUnderlineOffset: 3,
}));

export const Chosen = styled('ul')({
  display: 'grid',
  minWidth: 0,
  margin: 0,
  padding: 0,
  listStyle: 'none',
});

export const ChosenRow = styled('li')(({ theme }) => ({
  ...theme.typography.body,
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr) auto',
  alignItems: 'center',
  gap: theme.maker.space.sm,
  minHeight: 44,
  overflowWrap: 'anywhere',
  '& + &': { borderTop: `1px solid ${theme.maker.border.default}` },
}));
