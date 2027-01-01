'use client';

import { styled } from '@mui/material/styles';
import { Counts } from '../_feedback/styles';

/** A line for each answer: its words, the bar, how many and what part of the people. */
export const Bars = styled(Counts)(({ theme }) => ({
  '& > div': {
    gridTemplateColumns: 'minmax(0, 1fr) minmax(60px, 30%) 5ch 5ch',
    [theme.breakpoints.down('sm')]: {
      gridTemplateColumns: 'minmax(0, 1fr) 5ch 5ch',
      '& > [aria-hidden="true"]': { gridColumn: '1 / -1', gridRow: 2 },
    },
  },
  '& dt': { overflowWrap: 'anywhere' },
}));

export const Lead = styled('p')(({ theme }) => ({
  ...theme.typography.body,
  margin: 0,
  color: theme.maker.text.secondary,
}));
