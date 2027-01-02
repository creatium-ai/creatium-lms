'use client';

import { styled } from '@mui/material/styles';

/** One course on a line. Beside a long name, how many ask goes under it. */
export const List = styled('ul')(({ theme }) => ({
  listStyle: 'none',
  margin: 0,
  padding: 0,
  // A link is taller than its words, to be easy to tap. Without this the box looks empty below them.
  '&:last-child': { marginBottom: -12 },
  '& > li': {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: theme.maker.space.sm,
    minWidth: 0,
  },
  '& a': { minWidth: 0, overflowWrap: 'anywhere', lineHeight: 1.5 },
}));

/** An element of its own, so that the list above knows it is not the last one. */
export const More = styled('span')(({ theme }) => ({
  display: 'block',
  marginTop: theme.maker.space.xs,
}));
