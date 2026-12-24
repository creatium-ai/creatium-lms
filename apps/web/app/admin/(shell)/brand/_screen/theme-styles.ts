'use client';

import { styled } from '@mui/material/styles';

/** Side by side at every width: on a phone they are small, and still easy to tell apart. */
export const Tiles = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
  gap: theme.maker.space.lg,
  [theme.breakpoints.down('sm')]: { gap: theme.maker.space.sm },
}));

export const Tile = styled('label')(({ theme }) => {
  const { border, focusRing } = theme.maker;
  return {
    position: 'relative',
    display: 'grid',
    gap: theme.maker.space.xs,
    minWidth: 0,
    cursor: 'pointer',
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
      borderRadius: 12,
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
  justifyContent: 'space-between',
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
