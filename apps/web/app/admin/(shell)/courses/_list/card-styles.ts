'use client';

import { styled } from '@mui/material/styles';

/** As tall as the Draft label, so nothing moves when the numbers come. */
export const Foot = styled('span')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: theme.maker.space.xs,
  minHeight: 24,
  // Cut at the end where there is no room, so a card is never taller for it. It is read out whole.
  '& > span:first-of-type': {
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  '& > span + span': { flex: 'none' },
}));

export const Done = styled('span')(({ theme }) => ({
  color: theme.maker.text.primary,
  fontVariantNumeric: 'tabular-nums',
}));
