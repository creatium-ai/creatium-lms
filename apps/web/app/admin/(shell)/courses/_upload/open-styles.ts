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
  '& > div': { flex: '1 1 220px', minWidth: 0 },
  // The buttons are at the end of the row, below what they are for on a phone.
  [theme.breakpoints.up('sm')]: { '& > div + div': { flex: '0 0 auto' } },
}));
