'use client';

import { styled } from '@mui/material/styles';

const PICTURE_RADIUS = 16;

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
    // Room beside it for a name and its mark on one line.
    '@media (max-width: 359.95px)': { gridTemplateColumns: '88px minmax(0, 1fr)' },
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
    '& > svg': {
      display: 'block',
      width: '100%',
      height: 'auto',
      borderRadius: PICTURE_RADIUS,
      boxShadow: `0 0 0 1px ${border.default}`,
    },
    '&:hover > svg': { boxShadow: `0 0 0 1px ${border.input}` },
    // Off the picture, so it is as clear around a dark one. Forced colors keep an outline.
    '& input:checked ~ svg': { outline: `3px solid ${border.selected}`, outlineOffset: 3 },
    '&:has(input:focus-visible)': {
      outline: `${focusRing.width}px solid ${border.focused}`,
      outlineOffset: 8,
      borderRadius: PICTURE_RADIUS,
    },
  };
});

/** Beside or below the picture. */
export const About = styled('span')({ display: 'block', minWidth: 0, paddingInline: 4 });

export const Line = styled('span')(({ theme }) => ({
  ...theme.typography.bodySm,
  display: 'block',
  color: theme.maker.text.secondary,
}));

export const Name = styled('span')(({ theme }) => ({
  ...theme.typography.cardTitle,
  display: 'flex',
  alignItems: 'center',
  flexWrap: 'wrap',
  justifyContent: 'space-between',
  gap: `0 ${theme.maker.space.xs}px`,
  minWidth: 0,
  minHeight: 36,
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
  'input:checked ~ * &': { display: 'grid' },
}));
