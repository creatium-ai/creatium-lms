'use client';

import { styled } from '@mui/material/styles';

export const Group = styled('section')(({ theme }) => ({
  '& h2': {
    ...theme.typography.sectionHeader,
    fontSize: 18,
    lineHeight: 1.5,
    fontWeight: 500,
    letterSpacing: '-.015em',
    color: theme.maker.rail.bg,
    margin: '0 0 18px',
  },
}));

/** As high as the button that can stand in it, so nothing moves when that comes. */
export const Head = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  justifyContent: 'space-between',
  columnGap: theme.maker.space.sm,
  minHeight: theme.maker.controlHeight.input,
  margin: '-8px 0 9px',
  '&& h2': { margin: 0 },
}));

export const Tiles = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
  gap: theme.maker.space.md + theme.maker.space.xxs,
  '@media (max-width: 700px)': { gap: theme.maker.space.sm },
}));

export const Tile = styled('label')(({ theme }) => {
  const { border, focusRing } = theme.maker;
  return {
    position: 'relative',
    display: 'grid',
    gap: theme.maker.space.sm,
    lineHeight: 1,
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
      borderRadius: theme.maker.corner.controlLg,
      boxShadow: `0 0 0 1px #EFE7D8`,
    },
    '&:hover > svg': { boxShadow: `0 0 0 1px ${border.input}` },
    // Off the picture, so it is as clear around a dark one. Forced colors keep an outline.
    '& input:checked ~ svg': { outline: `2px solid ${border.selected}`, outlineOffset: 3 },
    '&:has(input:focus-visible)': {
      outline: `${focusRing.width}px solid ${border.focused}`,
      outlineOffset: 8,
      borderRadius: theme.maker.corner.controlLg,
    },
  };
});

export const About = styled('span')({ display: 'block', minWidth: 0 });

const caption = {
  fontSize: 14,
  fontWeight: 400,
  lineHeight: 1.5,
  letterSpacing: 0,
  '@media (max-width: 700px)': { fontSize: 13 },
};
export const Name = styled('span')(({ theme }) => ({
  ...caption,
  display: 'block',
  color: theme.maker.text.secondary,
  'input:checked ~ * &': { color: theme.maker.rail.bg, fontWeight: 500 },
}));
export const Photo = styled('button')(({ theme }) => ({
  ...caption,
  display: 'flex',
  flexDirection: 'column',
  gap: theme.maker.space.sm,
  '@media (max-width: 700px)': { fontSize: 13, gap: theme.maker.space.xs },
  color: theme.maker.text.secondary,
  background: 'none',
  border: 0,
  padding: 0,
  cursor: 'pointer',
  fontFamily: 'inherit',
  textAlign: 'left',
  minWidth: 0,
  '& > span:first-of-type': {
    display: 'flex',
    alignItems: 'center',
    gap: theme.maker.space.xs,
    '& svg': { color: theme.maker.rail.bg, '@media (max-width: 700px)': { display: 'none' } },
  },
  '& img, & > i': {
    width: '100%',
    aspectRatio: '16 / 10',
    objectFit: 'cover',
    borderRadius: theme.maker.corner.controlLg,
    boxShadow: '0 0 0 1px #EFE7D8',
  },
  '& > i': {
    display: 'grid',
    placeItems: 'center',
    fontStyle: 'normal',
    background: theme.maker.surface.card,
  },
  '&:hover img, &:hover > i': { boxShadow: '0 0 0 1px ' + theme.maker.border.input },
  '&:focus-visible': { outline: '2px solid ' + theme.maker.border.focused, outlineOffset: 4 },
}));
