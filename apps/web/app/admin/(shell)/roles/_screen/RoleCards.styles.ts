'use client';

import Card from '@mui/material/Card';
import { styled } from '@mui/material/styles';

const TWO_COLUMNS = '@container page (min-width: 560px)';

export const Cards = styled('ul')({
  listStyle: 'none',
  margin: 0,
  padding: 0,
  display: 'grid',
  // A card that is open does not stretch the one beside it.
  alignItems: 'start',
  gap: 10,
  [TWO_COLUMNS]: { gap: 20, gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' },
});

export const RoleCard = styled(Card)({ minWidth: 0, overflow: 'hidden' }) as typeof Card;

export const Heading = styled('h2')({ margin: 0 });

/** On a phone one row, name and count; with room for it a card that also says what it is for. */
export const Toggle = styled('button')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr) auto auto',
  alignItems: 'center',
  columnGap: theme.maker.space.sm,
  width: '100%',
  minHeight: 64,
  padding: '14px 20px',
  border: 0,
  borderRadius: 'inherit',
  background: 'transparent',
  color: theme.maker.scale.teal['700'],
  textAlign: 'start',
  cursor: 'pointer',
  '&:focus-visible': { outline: '2px solid currentColor', outlineOffset: -6 },
  '&[data-lead]': {
    background: `linear-gradient(150deg, ${theme.maker.scale.teal['600']}, ${theme.maker.scale.teal['800']})`,
    color: theme.maker.surface.card,
  },
  [TWO_COLUMNS]: { gridTemplateColumns: 'minmax(0, 1fr) auto', padding: 26 },
}));

export const Name = styled('span')(({ theme }) => ({
  ...theme.typography.cardTitle,
  fontSize: 17,
  overflowWrap: 'anywhere',
  [TWO_COLUMNS]: { ...theme.typography.sectionTitle, fontSize: 22 },
}));

export const Line = styled('span')(({ theme }) => ({
  ...theme.typography.body,
  display: 'none',
  color: theme.maker.text.secondary,
  '[data-lead] > &': { color: theme.maker.scale.teal['100'] },
  [TWO_COLUMNS]: { display: 'block', gridColumn: '1 / -1', gridRow: 2, marginTop: 6 },
}));

export const Count = styled('span')(({ theme }) => ({
  ...theme.typography.bodySm,
  fontSize: 15,
  fontWeight: 500,
  [TWO_COLUMNS]: { gridColumn: '1 / -1', gridRow: 3, marginTop: 18 },
}));

export const Turn = styled('span')({
  display: 'grid',
  opacity: 0.7,
  transition: 'transform 150ms',
  '[aria-expanded="true"] > &': { transform: 'rotate(180deg)' },
  '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
  [TWO_COLUMNS]: { gridColumn: 2, gridRow: 1 },
});

export const Allowed = styled('ul')(({ theme }) => ({
  listStyle: 'none',
  margin: 0,
  padding: `${theme.maker.space.xxs}px 20px ${theme.maker.space.sm}px`,
  display: 'grid',
  '&[hidden]': { display: 'none' },
  '& > li': {
    ...theme.typography.bodySm,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.maker.space.sm,
    minHeight: 44,
    borderTop: `1px solid ${theme.maker.border.default}`,
  },
}));
