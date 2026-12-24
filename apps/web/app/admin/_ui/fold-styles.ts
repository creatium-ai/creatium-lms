'use client';

import { styled } from '@mui/material/styles';
import { Card } from './parts';
import { rowCard, rowLine, rowStates } from './settings-styles';

/** One card for the rows that open, a line between them. */
export const Folds = styled(Card)(({ theme }) => rowCard(theme));

export const Fold = styled('section')({ minWidth: 0 });
export const Heading = styled('h2')({ margin: 0 });

export const Toggle = styled('button')(({ theme }) => ({
  ...rowLine(theme),
  ...rowStates(theme),
  border: 0,
  backgroundColor: 'transparent',
  textAlign: 'start',
  cursor: 'pointer',
}));

export const Title = styled('span')(({ theme }) => ({
  ...theme.typography.sectionHeader,
  flex: '1 1 auto',
  minWidth: 0,
  letterSpacing: '-0.015em',
  overflowWrap: 'anywhere',
  [theme.breakpoints.down('sm')]: { fontSize: 16 },
}));

export const State = styled('span')(({ theme }) => ({
  ...theme.typography.body,
  flex: 'none',
  color: theme.maker.text.secondary,
  '&:empty': { display: 'none' },
  [theme.breakpoints.down('sm')]: { fontSize: 14 },
}));

/** The arrow in a button that opens something: it points up while that is open. */
export const Turn = styled('span')({
  display: 'grid',
  flex: 'none',
  transition: 'transform 150ms',
  '[aria-expanded="true"] > &': { transform: 'rotate(180deg)' },
  '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
});

export const Panel = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.md,
  minWidth: 0,
  padding: `${theme.maker.space.sm}px var(--row-side) ${theme.maker.space.lg}px`,
  '&[hidden]': { display: 'none' },
}));

/** The one line that says what an open row is for. */
export const Lead = styled('p')(({ theme }) => ({
  ...theme.typography.bodySm,
  margin: 0,
  color: theme.maker.text.secondary,
}));
