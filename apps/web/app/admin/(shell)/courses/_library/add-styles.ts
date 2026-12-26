'use client';

import { styled } from '@mui/material/styles';

export const Group = styled('section')(({ theme }) => ({
  display: 'grid',
  gap: 12,
  minWidth: 0,
  '& + &': { marginTop: theme.maker.space.lg },
}));

export const GroupTitle = styled('h3')(({ theme }) => ({
  ...theme.typography.bodySm,
  margin: 0,
  color: theme.maker.text.secondary,
}));

export const Tiles = styled('ul')(({ theme }) => ({
  listStyle: 'none',
  display: 'grid',
  gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
  gap: 12,
  margin: 0,
  padding: 0,
  '&[data-across="3"]': { gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' },
  '&[data-across="5"]': { gridTemplateColumns: 'repeat(5, minmax(0, 1fr))' },
  [theme.breakpoints.down('sm')]: {
    gap: 10,
    '&, &[data-across="3"], &[data-across="5"]': {
      gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
    },
    // The last of an odd number has the row to itself.
    '&:is([data-across="3"], [data-across="5"]) > :last-child': { gridColumn: '1 / -1' },
  },
}));

/** What is made or uploaded here, side by side. A phone has them under each other. */
export const Pair = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
  gap: 12,
  '& span > span': { display: 'block' },
  [theme.breakpoints.down('sm')]: { gridTemplateColumns: 'minmax(0, 1fr)', gap: 10 },
}));

export const Tile = styled('button')(({ theme }) => {
  const { surface, surfaceHover, edge, edgeHover } = theme.maker.additive.card;
  return {
    ...theme.typography.label,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    width: '100%',
    height: '100%',
    minHeight: 124,
    padding: '18px 10px',
    border: `1px solid ${edge}`,
    borderRadius: 20,
    background: surface,
    color: theme.maker.text.primary,
    textAlign: 'center',
    cursor: 'pointer',
    transition: 'border-color 0.15s, background 0.15s',
    '&:hover': { background: surfaceHover, borderColor: edgeHover },
    '&:focus-visible': { outline: `2px solid ${theme.maker.border.focused}`, outlineOffset: 2 },
    '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
    [theme.breakpoints.down('sm')]: {
      flexDirection: 'row',
      justifyContent: 'flex-start',
      gap: 10,
      minHeight: 64,
      padding: '10px 12px',
      borderRadius: 18,
      textAlign: 'start',
    },
  };
});

export const Round = styled('span')(({ theme }) => ({
  flex: 'none',
  display: 'grid',
  placeItems: 'center',
  width: 48,
  height: 48,
  borderRadius: 999,
  background: theme.maker.scale.gold['100'],
  color: theme.maker.scale.teal['700'],
  [theme.breakpoints.down('sm')]: { width: 36, height: 36 },
}));

export const Note = styled('p')(({ theme }) => ({
  ...theme.typography.bodySm,
  margin: 0,
  color: theme.maker.text.secondary,
}));
