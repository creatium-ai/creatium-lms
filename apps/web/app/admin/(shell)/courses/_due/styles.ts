'use client';

import { styled } from '@mui/material/styles';

export const Field = styled('div')(({ theme }) => ({
  display: 'grid',
  justifyItems: 'start',
  gap: theme.maker.space.sm,
  minWidth: 0,
  '& > :last-child:not(:first-of-type)': { width: '100%', maxWidth: 320 },
}));
