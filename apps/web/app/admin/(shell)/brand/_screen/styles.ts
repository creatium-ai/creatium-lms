'use client';

import { styled } from '@mui/material/styles';

/** Two cards across, or one under the other where there is no room. */
export const Cards = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
  gap: theme.maker.space.lg,
  minWidth: 0,
  [theme.breakpoints.down('md')]: { gridTemplateColumns: 'minmax(0, 1fr)' },
}));

export const Fields = styled('div')({ display: 'grid', gap: 20, minWidth: 0 });

/** Also on the AI coach page, beside the picture chosen there. */
export const Small = styled('span')(({ theme }) => ({
  ...theme.typography.bodySm,
  color: theme.maker.text.secondary,
}));

export const Swatch = styled('button')(({ theme }) => {
  const { border, input, corner, focusRing } = theme.maker;
  return {
    ...theme.typography.body,
    display: 'flex',
    alignItems: 'center',
    gap: 12,
    width: '100%',
    minHeight: 48,
    padding: '0 12px',
    color: input.color.text,
    background: input.color.fillFocus,
    border: `1px solid ${border.input}`,
    borderRadius: corner.controlLg,
    cursor: 'pointer',
    '&:focus-visible': {
      outline: `${focusRing.width}px solid ${border.focused}`,
      outlineOffset: focusRing.offset,
    },
    '& i': {
      width: 26,
      height: 26,
      borderRadius: 7,
      boxShadow: `inset 0 0 0 1px ${theme.maker.additive.swatch.edge}`,
    },
  };
});

/** A picture and its buttons. A file can be dropped anywhere on it. */
export const PictureDrop = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: 14,
  minWidth: 0,
  borderRadius: theme.maker.corner.controlLg,
  '&[data-over="true"]': {
    outline: `2px dashed ${theme.maker.border.focused}`,
    outlineOffset: 6,
    background: theme.maker.input.color.dragoverFill,
  },
}));

/** On the menu's own color, as people will see the logo. Empty, it only holds the place of one. */
export const LogoPlate = styled('span')(({ theme }) => ({
  display: 'grid',
  placeItems: 'center',
  aspectRatio: '16 / 6',
  padding: 20,
  background: theme.maker.rail.bg,
  borderRadius: 16,
  '&[data-empty="true"]': {
    background: 'none',
    border: `1.5px dashed ${theme.maker.border.bold}`,
  },
  '& img': { maxWidth: '70%', maxHeight: 72, objectFit: 'contain' },
}));

export const Row = styled('div')({ display: 'flex', flexWrap: 'wrap', gap: 8 });

export const Picture = styled('img')(({ theme }) => ({
  display: 'block',
  width: '100%',
  aspectRatio: '16 / 6',
  objectFit: 'cover',
  borderRadius: 16,
  background: theme.maker.surface.inset,
}));
