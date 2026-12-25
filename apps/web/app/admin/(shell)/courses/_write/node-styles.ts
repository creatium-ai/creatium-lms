'use client';

import { styled } from '@mui/material/styles';
import { COARSE, glass, ring, TOUCH } from './write-styles';

/** Under a chosen picture, video or button. */
export const Chosen = styled('div')({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: 8,
  marginTop: 10,
});

export const Sizes = styled('div')(({ theme }) => ({
  ...glass(theme),
  display: 'flex',
  gap: 2,
  padding: 3,
  '& button': {
    ...theme.typography.label,
    minHeight: 32,
    paddingInline: 12,
    border: 0,
    borderRadius: 8,
    background: 'transparent',
    color: theme.maker.text.primary,
    cursor: 'pointer',
    '&[aria-pressed="true"]': {
      background: theme.maker.scale.gold['100'],
      color: theme.maker.scale.teal['700'],
    },
    ...ring(theme),
    [COARSE]: { minHeight: TOUCH },
  },
}));
