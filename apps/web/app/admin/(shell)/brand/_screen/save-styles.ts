'use client';

import { styled } from '@mui/material/styles';

export const Note = styled('div')(({ theme }) => ({
  ...theme.typography.bodySm,
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  color: theme.maker.text.secondary,
  outline: 0,
}));
