'use client';

import { styled } from '@mui/material/styles';
import { Card } from '../../../_ui/parts';

export const Cards = styled('div')({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr)',
  gap: 14,
  // The line for what was just done takes no room while it is empty.
  '& > div:not(:has(> div > *))': { position: 'absolute' },
});

/** One thing about the account: its name, how it stands, and one button. */
export const Setting = styled(Card)({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: '12px 20px',
  padding: '22px 26px',
  '@media (max-width: 859.95px)': { padding: 20 },
});

export const Name = styled('h2')(({ theme }) => ({
  ...theme.typography.sectionHeader,
  margin: 0,
  color: theme.maker.scale.teal['700'],
}));

export const State = styled('p')(({ theme }) => ({
  margin: '2px 0 0',
  color: theme.maker.text.secondary,
}));
