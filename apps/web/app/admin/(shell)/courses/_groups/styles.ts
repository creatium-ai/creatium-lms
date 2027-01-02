'use client';

import { styled } from '@mui/material/styles';

/** The way to the groups, small and alone at the end of its line. */
export const Line = styled('div')(({ theme }) => ({
  display: 'flex',
  justifyContent: 'flex-end',
  [theme.breakpoints.down('sm')]: { '& > button': { minHeight: 44 } },
}));

export const Form = styled('form')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.md,
  minWidth: 0,
}));

export const Part = styled('section')(({ theme }) => ({
  display: 'grid',
  justifyItems: 'start',
  gap: theme.maker.space.xs,
  minWidth: 0,
  '& > ul': { width: '100%' },
}));

export const Title = styled('h3')(({ theme }) => ({ ...theme.typography.label, margin: 0 }));

/** The names of one group of a split, which can be many. */
export const Names = styled('p')(({ theme }) => ({
  ...theme.typography.bodySm,
  margin: 0,
  color: theme.maker.text.secondary,
  overflowWrap: 'anywhere',
}));
