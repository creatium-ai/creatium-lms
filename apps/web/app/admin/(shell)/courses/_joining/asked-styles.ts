'use client';

import { styled } from '@mui/material/styles';

/** One course on a line. Beside a long name, how many ask goes under it. */
export const List = styled('ul')(({ theme }) => ({
  listStyle: 'none',
  margin: 0,
  padding: 0,
  '& > li': {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: theme.maker.space.sm,
    minWidth: 0,
  },
  '& a': { minWidth: 0, overflowWrap: 'anywhere' },
}));
