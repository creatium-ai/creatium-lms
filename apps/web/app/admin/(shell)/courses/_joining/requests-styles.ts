'use client';

import { styled } from '@mui/material/styles';

export const Parts = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.md,
  minWidth: 0,
  // No gap for a part that is not there, and one before the learners.
  '&:empty': { display: 'none' },
  marginBottom: theme.maker.space.md,
  '& > div:empty': { display: 'none' },
}));

export const Rows = styled('ul')(({ theme }) => ({
  listStyle: 'none',
  margin: `0 -${theme.maker.space.sm}px`,
  padding: 0,
  minWidth: 0,
  overflowWrap: 'anywhere',
  '& > li': { borderBottom: `1px solid ${theme.maker.border.default}` },
  '& > li:last-of-type': { borderBottom: 0 },
}));

/** The only one there is, in line with the title. */
export const One = styled('div')(({ theme }) => ({
  ...theme.typography.body,
  padding: `${theme.maker.space.xs}px ${theme.maker.space.sm}px`,
}));

export const Ways = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  gap: theme.maker.space.sm,
  marginTop: theme.maker.space.sm,
}));

export const Small = styled('p')(({ theme }) => ({
  ...theme.typography.bodySm,
  margin: 0,
  color: theme.maker.text.secondary,
}));
