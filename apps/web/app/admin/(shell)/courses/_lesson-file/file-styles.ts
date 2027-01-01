'use client';

import { styled } from '@mui/material/styles';

/** The file that was chosen: what it is, its name, and the way to another. */
export const Card = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'auto minmax(0, 1fr) auto',
  alignItems: 'center',
  gap: '12px 14px',
  minWidth: 0,
  padding: '14px 16px',
  border: `1px solid ${theme.maker.additive.card.edge}`,
  borderRadius: 20,
  background: theme.maker.additive.card.surface,
  // On a phone the button goes under the name, which can be long.
  [theme.breakpoints.down('sm')]: {
    gridTemplateColumns: 'auto minmax(0, 1fr)',
    '& > button': { gridColumn: '1 / -1', minHeight: 44 },
  },
}));

export const Name = styled('p')(({ theme }) => ({
  ...theme.typography.label,
  margin: 0,
  color: theme.maker.text.primary,
  overflowWrap: 'anywhere',
  '&:focus': { outline: 'none' },
}));

/** Under the name, over the whole width of the card. */
export const Progress = styled('div')(({ theme }) => ({
  gridColumn: '1 / -1',
  display: 'grid',
  gap: theme.maker.space.xs,
  minWidth: 0,
}));

export const Retry = styled('div')(({ theme }) => ({
  marginTop: theme.maker.space.sm,
  '& > button': { minHeight: 44 },
}));

/** The files of one lesson, with a thin line between them. */
export const Files = styled('ul')(({ theme }) => ({
  margin: 0,
  padding: 0,
  listStyle: 'none',
  '& > li': {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.maker.space.sm,
    paddingBlock: theme.maker.space.xs,
    borderBottom: `1px solid ${theme.maker.border.default}`,
  },
  '& > li > div': { minWidth: 0 },
}));
