'use client';

import { styled } from '@mui/material/styles';

export const List = styled('ul')(({ theme: { maker } }) => ({
  margin: 0,
  padding: 0,
  listStyle: 'none',
  overflow: 'hidden',
  background: maker.surface.card,
  border: `1px solid ${maker.additive.card.edge}`,
  borderRadius: maker.additive.card.corner,
  '& > li + li': { borderTop: `1px solid ${maker.border.default}` },
}));

export const Row = styled('a')(({ theme }) => ({
  ...theme.typography.body,
  display: 'grid',
  gridTemplateColumns: 'auto minmax(0, 1fr) auto',
  alignItems: 'center',
  gap: 16,
  padding: '16px 22px',
  color: theme.maker.text.primary,
  textDecoration: 'none',
  '&:hover': { background: theme.maker.surface.inset },
  '&:focus-visible': { outline: `2px solid ${theme.maker.border.focused}`, outlineOffset: -4 },
  [theme.breakpoints.down('sm')]: { gap: 12, padding: 14 },
}));

export const Tile = styled('i')(({ theme }) => ({
  ...theme.typography.cardTitle,
  display: 'grid',
  // Named, so that a picture's height is a part of the tile and not of itself.
  gridTemplate: '100% / 100%',
  placeItems: 'center',
  width: 52,
  height: 52,
  overflow: 'hidden',
  borderRadius: theme.maker.corner.controlMd,
  fontStyle: 'normal',
  background: theme.maker.scale.gold['100'],
  color: theme.maker.scale.gold['800'],
  '& > img': { width: '78%', height: '78%', objectFit: 'contain' },
}));

export const Words = styled('span')(({ theme }) => ({
  display: 'grid',
  gap: 2,
  minWidth: 0,
  overflowWrap: 'anywhere',
  '& > strong': { ...theme.typography.cardTitle, color: theme.maker.scale.teal['700'] },
  '& > span': { ...theme.typography.bodySm, color: theme.maker.text.secondary },
  [theme.breakpoints.down('sm')]: { '& > [data-address="wide"]': { display: 'none' } },
}));

export const Head = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'baseline',
  gap: '2px 12px',
  marginBottom: 10,
  '& > h2': { ...theme.typography.sectionHeader, margin: 0, color: theme.maker.scale.teal['700'] },
  '& > span': { color: theme.maker.text.secondary },
}));
