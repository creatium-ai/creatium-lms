'use client';

import { styled } from '@mui/material/styles';

export const Open = styled('ul')({ margin: 0, padding: 0, listStyle: 'none' });

export const OpenRow = styled('li')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: theme.maker.space.sm,
  padding: `${theme.maker.space.sm}px 0`,
  '& + &': { borderTop: `1px solid ${theme.maker.border.default}` },
  // Only the text grows: buttons in a group of their own stay at the end of the row.
  '& > div:first-of-type': { flex: '1 1 220px', minWidth: 0 },
  [theme.breakpoints.down('sm')]: { '& > div + div': { flex: '1 1 220px' } },
}));
