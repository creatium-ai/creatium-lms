'use client';

import { styled } from '@mui/material/styles';

/** As tall as the Draft label, so nothing moves when the numbers come. */
export const Foot = styled('span')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: theme.maker.space.xs,
  minHeight: 24,
  '& > span:first-of-type': { minWidth: 0 },
  '& > span + span': { flex: 'none' },
}));

export const Done = styled('span')(({ theme }) => ({
  color: theme.maker.text.primary,
  fontVariantNumeric: 'tabular-nums',
}));
