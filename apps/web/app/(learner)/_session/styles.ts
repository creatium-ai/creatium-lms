'use client';

import { styled } from '@mui/material/styles';
import { TEAL } from '../_course/tones';

const LINE = '1px solid color-mix(in srgb, currentColor 14%, transparent)';

/** The dates under each other, on the sheet of the lesson. */
export const Parts = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr)',
  gap: theme.maker.space.lg,
  minWidth: 0,
  textAlign: 'start',
  color: theme.maker.text.primary,
}));

export const Heading = styled('h2')(({ theme }) => ({
  ...theme.typography.label,
  margin: 0,
  color: TEAL,
}));

export const Group = styled('section')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.md,
  minWidth: 0,
}));

export const Dates = styled('ul')({
  display: 'grid',
  minWidth: 0,
  margin: 0,
  padding: 0,
  listStyle: 'none',
});

/** One date: when and where, and its button beside it or, on a phone, under it. */
export const OneDate = styled('li')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: theme.maker.space.md,
  minWidth: 0,
  paddingBlock: theme.maker.space.md,
  borderTop: LINE,
  [theme.breakpoints.down('sm')]: { '& > button': { width: '100%' } },
}));

export const About = styled('div')(({ theme }) => ({
  ...theme.typography.body,
  display: 'grid',
  flex: '1 1 240px',
  gap: theme.maker.space.xs,
  minWidth: 0,
  overflowWrap: 'anywhere',
  '& p': { margin: 0 },
  '& time': { fontWeight: 500 },
  '& a': { color: TEAL },
}));

export const Quiet = styled('p')(({ theme }) => ({
  ...theme.typography.body,
  margin: 0,
  color: theme.maker.text.secondary,
}));
