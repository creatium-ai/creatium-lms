'use client';

import { styled } from '@mui/material/styles';
import { ON_GOLD, TEAL } from './tones';

const SIZE = 56;

export const Mark = styled('div')(({ theme }) => ({
  ...theme.typography.sectionTitle,
  display: 'grid',
  justifyItems: 'center',
  gap: theme.maker.space.sm,
  maxWidth: '100%',
  color: TEAL,
  overflowWrap: 'anywhere',
  textWrap: 'balance',
  '& > span': {
    display: 'grid',
    placeItems: 'center',
    width: SIZE,
    height: SIZE,
    color: ON_GOLD,
    background: 'var(--gold)',
    borderRadius: '50%',
  },
}));
