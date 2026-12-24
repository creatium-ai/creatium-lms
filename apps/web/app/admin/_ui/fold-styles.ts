'use client';

import { styled } from '@mui/material/styles';
import { Card } from './parts';

const CARD_SIDES = 'var(--fold-sides)';

/** One card for the rows that open, a line between them. */
export const Folds = styled(Card)(({ theme }) => ({
  // The sides of a section card, so the words line up with the card above.
  '--fold-sides': `${theme.maker.space.xl}px`,
  // A focus ring at the edge must stay whole.
  overflow: 'visible',
  '& > * + *': { borderTop: `1px solid ${theme.maker.border.default}` },
  [theme.breakpoints.down('md')]: {
    '--fold-sides': `${theme.maker.space.md + theme.maker.space.xxs}px`,
  },
}));

export const Fold = styled('section')({ minWidth: 0 });
export const Heading = styled('h2')({ margin: 0 });

export const Toggle = styled('button')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr) auto auto',
  alignItems: 'center',
  columnGap: theme.maker.space.sm,
  width: '100%',
  minHeight: 72,
  padding: `14px ${CARD_SIDES}`,
  border: 0,
  borderRadius: theme.maker.additive.card.corner,
  background: 'transparent',
  color: theme.maker.scale.teal['700'],
  textAlign: 'start',
  cursor: 'pointer',
  '&:focus-visible': { outline: '2px solid currentColor', outlineOffset: -6 },
}));

export const Title = styled('span')(({ theme }) => ({
  ...theme.typography.cardTitle,
  minWidth: 0,
  overflowWrap: 'anywhere',
}));

export const State = styled('span')(({ theme }) => ({
  ...theme.typography.bodySm,
  color: theme.maker.text.secondary,
}));

/** The arrow in a button that opens something: it points up while that is open. */
export const Turn = styled('span')({
  display: 'grid',
  opacity: 0.7,
  transition: 'transform 150ms',
  '[aria-expanded="true"] > &': { transform: 'rotate(180deg)' },
  '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
});

export const Panel = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.md,
  minWidth: 0,
  padding: `${theme.maker.space.xxs}px ${CARD_SIDES} ${theme.maker.space.lg}px`,
  '&[hidden]': { display: 'none' },
}));

/** The one line that says what an open row is for. */
export const Lead = styled('p')(({ theme }) => ({
  ...theme.typography.bodySm,
  margin: 0,
  color: theme.maker.text.secondary,
}));
