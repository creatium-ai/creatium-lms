'use client';

import { styled } from '@mui/material/styles';

export const Places = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: theme.maker.space.sm,
  [theme.breakpoints.down('sm')]: { '& > button': { minHeight: 44 } },
}));

/** What is open in place of the area for a file of this computer. */
export const Open = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.sm,
  minWidth: 0,
  padding: theme.maker.space.md,
  border: `1px solid ${theme.maker.additive.card.edge}`,
  borderRadius: 20,
  background: theme.maker.additive.card.surface,
}));

export const Head = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: theme.maker.space.sm,
  '& > h3': { flex: '1 1 160px' },
  [theme.breakpoints.down('sm')]: { '& > button': { minHeight: 44 } },
}));

export const Title = styled('h3')(({ theme }) => ({
  ...theme.typography.label,
  margin: 0,
  minWidth: 0,
  overflowWrap: 'anywhere',
  color: theme.maker.text.primary,
  '&:focus': { outline: 'none' },
}));

export const Entries = styled('ul')({
  display: 'grid',
  margin: 0,
  padding: 0,
  maxHeight: 320,
  overflowY: 'auto',
  listStyle: 'none',
});

export const Entry = styled('button')(({ theme }) => ({
  ...theme.typography.bodySm,
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr) auto',
  alignItems: 'center',
  gap: theme.maker.space.sm,
  width: '100%',
  minHeight: 44,
  padding: `${theme.maker.space.xs}px ${theme.maker.space.sm}px`,
  border: 0,
  borderRadius: theme.maker.corner.default,
  background: 'none',
  color: theme.maker.text.primary,
  textAlign: 'start',
  cursor: 'pointer',
  '& > span:first-of-type': { overflowWrap: 'anywhere' },
  '& > span:last-of-type': { color: theme.maker.text.secondary },
  '&:hover:not(:disabled)': { background: theme.maker.additive.designColour.paper500 },
  '&:focus-visible': { outline: `2px solid ${theme.maker.border.focused}`, outlineOffset: -2 },
  '&:disabled': { cursor: 'default', color: theme.maker.text.secondary },
}));
