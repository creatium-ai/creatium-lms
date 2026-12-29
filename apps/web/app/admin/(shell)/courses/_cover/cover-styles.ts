'use client';

import { styled } from '@mui/material/styles';
import { SHORT_SCREEN } from '@open-lms/maker-ui';

const BESIDE = '240px minmax(0, 300px)';
/** The buttons at the bottom of the window lie over the page: what is scrolled to clears them. */
const BOTTOM_BAR = 112;
/** White glass. The lightest that still keeps the words readable over a black picture. */
const GLASS = 'rgb(255 255 255 / 0.58)';

/** The picture, and its choices once they are asked for: under it, or beside it. */
export const Picker = styled('div')(({ theme }) => ({
  position: 'relative',
  display: 'grid',
  gap: theme.maker.space.md,
  minWidth: 0,
  '&[data-wide]': { gridTemplateColumns: BESIDE, alignItems: 'start' },
  [theme.breakpoints.between('sm', 'md')]: {
    gridTemplateColumns: BESIDE,
    alignItems: 'start',
  },
  // Beside a form they hang under the picture's card, over the page, so nothing moves.
  [theme.breakpoints.up('md')]: {
    '&:not([data-wide]) > [data-panel]': {
      position: 'absolute',
      zIndex: 1,
      top: 'calc(100% + 12px)',
      insetInline: 0,
    },
  },
  [SHORT_SCREEN]: {
    gridTemplateColumns: BESIDE,
    alignItems: 'start',
    '&:not([data-wide]) > [data-panel]': { position: 'static' },
  },
  [theme.breakpoints.down('sm')]: {
    '&, &[data-wide]': { gridTemplateColumns: 'minmax(0, 1fr)' },
  },
}));

/** Always a square: a picture of any other shape is cut around its middle. */
export const Frame = styled('div')({
  position: 'relative',
  aspectRatio: '1 / 1',
  minWidth: 0,
  '& > img': {
    display: 'block',
    width: '100%',
    height: '100%',
    objectFit: 'cover',
    borderRadius: 16,
  },
});

export const Change = styled('button')(({ theme }) => ({
  ...theme.typography.body2,
  position: 'absolute',
  right: 12,
  bottom: 12,
  display: 'inline-flex',
  alignItems: 'center',
  gap: 8,
  minHeight: 44,
  padding: '0 16px 0 12px',
  border: '1px solid rgb(255 255 255 / 0.85)',
  borderRadius: 10,
  background: GLASS,
  backdropFilter: 'blur(16px) saturate(1.5)',
  color: theme.maker.scale.teal['900'],
  fontWeight: 500,
  cursor: 'pointer',
  '&:hover': { background: 'rgb(255 255 255 / 0.76)' },
  // Two rings, so that one of them is seen on any picture.
  '&:focus-visible': {
    outline: `3px solid ${theme.maker.border.focused}`,
    outlineOffset: 2,
    boxShadow: '0 0 0 2px #fff',
  },
  '&:disabled': { cursor: 'default', opacity: 0.7 },
}));

export const Panel = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.sm,
  minWidth: 0,
  padding: 14,
  border: '1px solid #fff',
  borderRadius: 20,
  outline: `1px solid ${theme.maker.border.default}`,
  background: 'linear-gradient(135deg, rgb(255 255 255 / 0.72), rgb(255 255 255 / 0.4))',
  backdropFilter: 'blur(18px) saturate(1.4)',
  scrollMarginBottom: BOTTOM_BAR,
}));

/** Always there for a screen reader, but it takes no room until there is something to see. */
export const Answer = styled('div')({
  gridColumn: '1 / -1',
  scrollMarginBottom: BOTTOM_BAR,
  '&:not(:has([data-tone]))': { position: 'absolute' },
});

export const Grid = styled('div')({
  display: 'grid',
  gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
  gap: 10,
});

/** One group for a screen reader, and its pictures are cells of the grid around it. */
export const Photos = styled('div')({ display: 'contents' });

/** One small picture. The radio button is over all of it, unseen, so a press anywhere picks it. */
export const Choice = styled('label')(({ theme }) => ({
  position: 'relative',
  display: 'block',
  aspectRatio: '1 / 1',
  borderRadius: 10,
  cursor: 'pointer',
  '& > input': {
    position: 'absolute',
    inset: 0,
    width: '100%',
    height: '100%',
    margin: 0,
    opacity: 0,
    cursor: 'inherit',
  },
  '& > img': {
    display: 'block',
    width: '100%',
    height: '100%',
    objectFit: 'cover',
    borderRadius: 'inherit',
  },
  '&:has(:checked)': {
    outline: `2px solid ${theme.maker.scale.gold['500']}`,
    outlineOffset: 2,
  },
  '&:has(:focus-visible)': {
    outline: `3px solid ${theme.maker.border.focused}`,
    outlineOffset: 2,
  },
  '&:has(:disabled)': { cursor: 'default', opacity: 0.6 },
}));

/** Under the pictures: whose key a picture is made with, and that it takes a while. */
export const Note = styled('p')(({ theme }) => ({
  ...theme.typography.caption,
  margin: 0,
  color: theme.maker.text.secondary,
}));

/** A tile that does something: upload a picture, or make one. */
export const Tile = styled('button')(({ theme }) => ({
  ...theme.typography.caption,
  display: 'grid',
  placeItems: 'center',
  alignContent: 'center',
  gap: 4,
  aspectRatio: '1 / 1',
  minWidth: 0,
  padding: 0,
  border: `1px dashed ${theme.maker.scale.gold['600']}`,
  borderRadius: 10,
  background: 'rgb(255 255 255 / 0.4)',
  color: theme.maker.scale.teal['700'],
  fontWeight: 500,
  cursor: 'pointer',
  '&:hover': { background: 'rgb(255 255 255 / 0.8)' },
  '&:focus-visible': { outline: `3px solid ${theme.maker.border.focused}`, outlineOffset: 2 },
  '&:disabled': { cursor: 'default', opacity: 0.6 },
}));
