'use client';

import { styled } from '@mui/material/styles';

export const Tiles = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
  gap: theme.maker.space.lg - theme.maker.borderWidth.default * 2,
  '@media (max-width: 700px)': { gap: theme.maker.corner.controlMd },
}));

export const Tile = styled('label')(({ theme }) => {
  const { border, focusRing } = theme.maker;
  return {
    position: 'relative',
    display: 'grid',
    gap: theme.maker.space.sm,
    minWidth: 0,
    cursor: 'pointer',
    '@media (max-width: 700px)': { gap: theme.maker.space.xs },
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
      borderRadius: theme.maker.corner.container,
      boxShadow: `0 0 0 1px ${border.default}`,
    },
    '&:hover > svg': { boxShadow: `0 0 0 1px ${border.input}` },
    // Off the picture, so it is as clear around a dark one. Forced colors keep an outline.
    '& input:checked ~ svg': { outline: `3px solid ${border.selected}`, outlineOffset: 1 },
    '&:has(input:focus-visible)': {
      outline: `${focusRing.width}px solid ${border.focused}`,
      outlineOffset: 8,
      borderRadius: theme.maker.corner.container,
    },
  };
});

/** Beside or below the picture. */
export const About = styled('span')({ display: 'block', minWidth: 0, paddingInline: 4 });

export const Name = styled('span')(({ theme }) => ({
  ...theme.typography.body,
  display: 'flex',
  alignItems: 'center',
  '@media (max-width: 700px)': { ...theme.typography.bodySm },
  justifyContent: 'space-between',
  minWidth: 0,

  color: theme.maker.text.primary,
}));

export const Check = styled('span')(({ theme }) => ({
  display: 'none',
  placeItems: 'center',
  width: 26,
  height: 26,
  '@media (max-width: 700px)': { width: 20, height: 20 },
  '@media (max-width: 359.95px)': { width: 16, height: 16 },
  borderRadius: '50%',
  color: theme.maker.text.onAction,
  background: theme.maker.surface.selected,
  'input:checked ~ * &': { display: 'grid' },
}));
