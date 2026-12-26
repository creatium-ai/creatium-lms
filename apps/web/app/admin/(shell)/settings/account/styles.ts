'use client';

import { styled } from '@mui/material/styles';
import { rowLine } from '../../../_ui/settings-styles';

export const Cards = styled('div')({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr)',
  gap: 14,
  // The line for what was just done takes no room while it is empty.
  '& > div:not(:has(> div > *))': { position: 'absolute' },
});

/** One thing about the account: its icon, its name, how it stands, and one button. */
export const Setting = styled('li')(({ theme }) => ({
  ...rowLine(theme),
  '@media (max-width: 380px)': {
    '&:has([role="status"])': {
      display: 'grid',
      gridTemplateColumns: 'auto minmax(0, 1fr)',
      gap: 10,
      '& > button': { gridColumn: '2', justifySelf: 'start' },
    },
  },
}));

/** The name and how it stands: on one line, or one under the other on a phone. */
export const Words = styled('div')(({ theme }) => ({
  display: 'flex',
  flex: '1 1 0',
  alignItems: 'baseline',
  justifyContent: 'space-between',
  gap: '2px 20px',
  minWidth: 0,
  [theme.breakpoints.down('sm')]: { display: 'grid', justifyContent: 'start' },
}));

export const Name = styled('h2')(({ theme }) => ({
  ...theme.typography.sectionHeader,
  margin: 0,
  letterSpacing: '-0.015em',
  [theme.breakpoints.down('sm')]: { fontSize: 16 },
}));

export const State = styled('p')(({ theme }) => ({
  ...theme.typography.body,
  margin: 0,
  color: theme.maker.text.secondary,
  [theme.breakpoints.down('sm')]: { fontSize: 14 },
}));
