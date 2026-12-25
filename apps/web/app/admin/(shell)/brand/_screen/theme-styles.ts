'use client';

import { styled } from '@mui/material/styles';

/** Side by side. On a phone one below the other, each with its name beside its picture. */
export const Tiles = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
  gap: theme.maker.space.lg,
  [theme.breakpoints.down('sm')]: {
    gridTemplateColumns: 'minmax(0, 1fr)',
    gap: theme.maker.space.sm,
  },
}));

export const Tile = styled('label')(({ theme }) => {
  const { border, focusRing } = theme.maker;
  return {
    position: 'relative',
    display: 'grid',
    gap: theme.maker.space.xs,
    minWidth: 0,
    cursor: 'pointer',
    [theme.breakpoints.down('sm')]: {
      gridTemplateColumns: '128px minmax(0, 1fr)',
      gap: theme.maker.space.sm,
      alignItems: 'center',
    },
    // Over the whole tile and unseen, so a screen reader's focus is drawn around all of it.
    '& input': {
      position: 'absolute',
      inset: 0,
      width: '100%',
      height: '100%',
      margin: 0,
      opacity: 0,
      cursor: 'inherit',
    },
    '& img': {
      display: 'block',
      width: '100%',
      height: 'auto',
      borderRadius: 16,
      boxShadow: `0 0 0 1px ${border.default}`,
    },
    '&:hover img': { boxShadow: `0 0 0 1px ${border.input}` },
    '& input:checked ~ img': { boxShadow: `0 0 0 3px ${border.selected}` },
    '& input:focus-visible ~ img': {
      outline: `${focusRing.width}px solid ${border.focused}`,
      outlineOffset: 5,
    },
  };
});

export const Name = styled('span')(({ theme }) => ({
  ...theme.typography.cardTitle,
  display: 'flex',
  alignItems: 'center',
  flexWrap: 'wrap',
  justifyContent: 'space-between',
  gap: `0 ${theme.maker.space.xs}px`,
  minWidth: 0,
  minHeight: 44,
  paddingInline: 4,
  color: theme.maker.text.primary,
}));

export const Check = styled('span')(({ theme }) => ({
  display: 'none',
  placeItems: 'center',
  width: 26,
  height: 26,
  borderRadius: '50%',
  color: theme.maker.text.onAction,
  background: theme.maker.surface.selected,
  'input:checked ~ * > &': { display: 'grid' },
}));
