'use client';

import { styled } from '@mui/material/styles';

export const Stack = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.lg,
  minWidth: 0,
}));

export const Form = Stack.withComponent('form');

export const Row = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: theme.maker.space.sm,
  minWidth: 0,
}));

export const SavedKey = styled('div')(({ theme }) => ({
  ...theme.typography.bodySm,
  display: 'grid',
  flex: '1 1 240px',
  minWidth: 0,
  overflowWrap: 'anywhere',
  '& > span': { color: theme.maker.text.secondary },
}));

/** What can be done, at the end of the card; what came of it on the left. On a phone side by side. */
export const Actions = styled(Row)({
  justifyContent: 'flex-end',
  '& > p': { flex: '1 1 200px' },
  '@media (max-width: 599.95px)': { '& > p': { flexBasis: '100%' }, '& > button': { flex: 1 } },
});

export const WIDE = '@container tiles (min-width: 720px)';

/** Maker's radios as tiles. A set of three stacks on a phone. */
export const ProviderCards = styled('div', { shouldForwardProp: (prop) => prop !== 'columns' })<{
  columns?: 3 | 4;
}>(({ theme, columns = 4 }) => ({
  container: 'tiles / inline-size',
  minWidth: 0,
  '& [role=radiogroup]': {
    display: 'grid',
    gridTemplateColumns: columns === 3 ? 'minmax(0, 1fr)' : 'repeat(2, minmax(0, 1fr))',
    gap: theme.maker.space.sm,
    [WIDE]: { gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` },
  },
  '& [role=radio]': {
    gridTemplateColumns: 'minmax(0, 1fr)',
    padding: theme.maker.space.md,
    borderRadius: theme.maker.additive.card.corner,
    border: `1px solid ${theme.maker.border.default}`,
    background: theme.maker.surface.card,
  },
  // The line around the tile says which one is chosen.
  '& [role=radio] > [aria-hidden]:first-of-type': { display: 'none' },
  '& [role=radio][aria-checked=true]': {
    borderColor: theme.maker.border.focused,
    boxShadow: `inset 0 0 0 1px ${theme.maker.border.focused}`,
  },
  '& [role=radio]:focus-visible': {
    outline: `2px solid ${theme.maker.border.focused}`,
    outlineOffset: 2,
  },
}));

/** Always there and one line tall, so the page does not move when it speaks. */
export const Said = styled('p')(({ theme }) => ({
  ...theme.typography.bodySm,
  margin: 0,
  minHeight: '1.5em',
  color: theme.maker.text.secondary,
}));
