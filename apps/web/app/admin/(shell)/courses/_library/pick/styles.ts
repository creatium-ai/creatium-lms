'use client';

import { styled, type Theme, type CSSObject } from '@mui/material/styles';
import { Tile as PlainTile } from '../add-styles';

export const Stack = styled('div')(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  gap: theme.maker.space.sm,
  minWidth: 0,
}));

/** The search, the types and, when there are several, the module. They stay where they are. */
export const Tools = styled('div')(({ theme }) => ({
  flex: 'none',
  display: 'flex',
  alignItems: 'flex-end',
  gap: theme.maker.space.sm,
  '& > *': { flex: '1 1 0', minWidth: 0 },
  '& > :first-child': { flexGrow: 3 },
  [theme.breakpoints.down('sm')]: {
    flexWrap: 'wrap',
    '& > :first-child': { flexBasis: '100%' },
  },
}));

/** What scrolls. The room around it is for the ring of the item that has the focus. */
export const Results = styled('div')(({ theme }) => ({
  flex: '1 1 auto',
  display: 'grid',
  alignContent: 'start',
  gap: theme.maker.space.sm,
  minWidth: 0,
  minHeight: 0,
  margin: '0 -5px',
  padding: '5px 5px 20px',
  overflowY: 'auto',
}));

/** It takes focus when "Show more" goes away, so it has no outline of its own. */
export const Items = styled('ul')(({ theme }) => ({
  listStyle: 'none',
  display: 'grid',
  // Four in a row in a wide window, two or three on a tablet.
  gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
  '@media (max-width: 888px)': { gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' },
  '@media (max-width: 676px)': { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' },
  gap: theme.maker.space.sm,
  margin: 0,
  padding: 0,
  minWidth: 0,
  '& > li': { minWidth: 0 },
  '&:focus': { outline: 'none' },
  '&[aria-busy="true"]': { opacity: 0.55 },
  [theme.breakpoints.down('sm')]: { gridTemplateColumns: 'minmax(0, 1fr)', gap: 8 },
}));

function tileStates({ maker }: Theme): CSSObject {
  const { surface, border, borderWidth, ring } = maker;
  return {
    borderColor: border.default,
    '&:focus-visible': {
      outline: borderWidth.focused + 'px solid ' + border.focused,
      boxShadow: ring.focused,
    },
    '&:hover': { borderColor: border.input, background: surface.actionSecondaryHover },
    '&:disabled': { opacity: 0.55, cursor: 'default' },
    '&[aria-pressed="true"], &[aria-pressed="true"]:hover': {
      borderColor: border.selected,
      outline: borderWidth.default + 'px solid ' + border.selected,
      outlineOffset: 0,
      '&:focus-visible': { outlineOffset: borderWidth.focused, boxShadow: ring.focused },
      background: surface.actionSecondary,
    },
    '&[data-preview]': {
      cursor: 'default',
      height: 'auto',
      '&:hover': { background: surface.actionSecondary },
    },
  };
}

export const Tile = styled(PlainTile)(({ theme }) => {
  const { surface, corner, space, controlHeight } = theme.maker;
  const row = controlHeight.input + space.lg;
  return {
    ...tileStates(theme),
    position: 'relative',
    alignItems: 'stretch',
    '&[data-choice] > :first-child': {
      height: controlHeight.lg + controlHeight.input,
      aspectRatio: 'auto',
    },
    justifyContent: 'flex-start',
    minHeight: 0,
    overflow: 'hidden',
    gap: 0,
    padding: 0,
    borderRadius: corner.controlLg,
    background: surface.actionSecondary,
    textAlign: 'start',
    [theme.breakpoints.down('sm')]: {
      alignItems: 'center',
      gap: space.sm,
      minHeight: row,
      padding: 0,
      paddingRight: space.xs,
      '&[data-choice] > :first-child': { height: '100%', minHeight: row, width: row },
      '&[aria-pressed=true]': { paddingRight: controlHeight.lg },
      borderRadius: corner.controlLg,
    },
  };
});

export const Frame = styled('span')(({ theme }) => ({
  display: 'grid',
  position: 'relative',
  placeItems: 'center',
  aspectRatio: '16 / 9',
  '[aria-pressed] > &': { aspectRatio: '2.17 / 1' },
  width: '100%',
  overflow: 'hidden',
  flex: 'none',
  color: theme.maker.surface.action,
  background: theme.maker.surface.selectedSubtle,
  [theme.breakpoints.down('sm')]: { width: 104, minHeight: 66, alignSelf: 'stretch' },
}));

export const Picture = styled('img')({
  position: 'absolute',
  inset: 0,
  height: '100%',
  width: '100%',
  objectFit: 'cover',
});

export const Drawing = styled('span')({
  display: 'grid',
  placeItems: 'center',
  '& svg': { width: 26, height: 26 },
});

export const PreviewTitle = styled('span')(({ theme }) => ({
  ...theme.typography.label,
  fontSize: theme.typography.fieldValue.fontSize,
  display: 'block',
  marginBottom: 8,
}));

export const Tick = styled('span')(({ theme }) => ({
  display: 'grid',
  placeItems: 'center',
  position: 'absolute',
  top: theme.maker.space.xs,
  right: theme.maker.space.xs,
  width: theme.maker.controlHeight.xs,
  height: theme.maker.controlHeight.xs,
  background: theme.maker.surface.action,
  color: theme.maker.text.onAction,
  borderRadius: theme.maker.corner.controlSm,
  [theme.breakpoints.down('sm')]: { top: '50%', transform: 'translateY(-50%)', right: 12 },
}));

export const Words = styled('span')(({ theme }) => ({
  flex: 1,
  display: 'grid',
  alignContent: 'start',
  gap: 2,
  padding: '10px 12px 12px',
  minWidth: 0,
  overflowWrap: 'anywhere',
  [theme.breakpoints.down('sm')]: { padding: 0 },
}));

export const Name = styled('span')(({ theme }) => ({
  ...theme.typography.label,
  fontSize: theme.typography.fieldValue.fontSize,
  display: '-webkit-box',
  overflow: 'hidden',
  color: theme.maker.text.primary,
  lineHeight: 1.3,
  WebkitBoxOrient: 'vertical',
  WebkitLineClamp: 2,
}));

export const Quiet = styled('span')(({ theme }) => ({
  ...theme.typography.bodySm,
  color: theme.maker.text.secondary,
  fontSize: theme.typography.caption.fontSize,
  fontWeight: 400,
}));

export const Nothing = styled('p')(({ theme }) => ({
  ...theme.typography.bodySm,
  margin: 0,
  padding: '20px 0',
  textAlign: 'center',
  color: theme.maker.text.secondary,
}));
