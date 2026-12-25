'use client';

import { styled } from '@mui/material/styles';
import { PageStack } from '../../../_ui/parts';

/** The heading, Publish and the groups share one calm column in the middle of the page. */
export const Column = styled(PageStack)({ width: '100%', maxWidth: 720, margin: '0 auto' });

export const Groups = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr)',
  gap: theme.maker.space.lg,
  width: '100%',
  '& > section': {
    background: theme.maker.surface.card,
    borderColor: theme.maker.additive.card.edgeHover,
    boxShadow: `0 3px 10px color-mix(in srgb, ${theme.maker.text.primary} 6%, transparent)`,
  },
}));

export const Rows = styled('div')({ display: 'grid', gap: 18, minWidth: 0 });

/** A picture, its name and its buttons. A file can be dropped anywhere on it. */
export const PictureRow = styled('div')(({ theme }) => ({
  ...theme.typography.body,
  display: 'grid',
  gridTemplateColumns: 'auto minmax(0, 1fr) auto',
  alignItems: 'center',
  gap: 12,
  minWidth: 0,
  color: theme.maker.text.primary,
  borderRadius: theme.maker.corner.controlLg,
  '& > span': { overflowWrap: 'anywhere' },
  '&[data-over="true"]': {
    outline: `2px dashed ${theme.maker.border.focused}`,
    outlineOffset: 6,
    background: theme.maker.input.color.dragoverFill,
  },
  // On a phone the buttons go under the name, easy to hit with a thumb.
  [theme.breakpoints.down('sm')]: {
    gridTemplateColumns: 'auto minmax(0, 1fr)',
    rowGap: 6,
    '& > i': { gridRow: 'span 2' },
  },
}));

/** Reset comes on the side with room, so Change never moves. */
export const Buttons = styled('div')(({ theme }) => ({
  display: 'flex',
  flexDirection: 'row-reverse',
  gap: 4,
  '& button': { minHeight: 44, flex: 'none' },
  [theme.breakpoints.down('sm')]: { flexDirection: 'row' },
}));

export const Thumb = styled('i')(({ theme }) => ({
  display: 'grid',
  // A picture's own size must not make the row taller than the box: it would sit too low.
  gridTemplateRows: '100%',
  placeItems: 'center',
  width: 104,
  height: 62,
  marginRight: 4,
  overflow: 'hidden',
  borderRadius: 12,
  background: theme.maker.surface.inset,
  '& > img': { width: '100%', height: '100%', objectFit: 'cover' },
  // As people will see the logo in the menu.
  '&[data-kind="logo"]': { background: theme.maker.rail.bg },
  '&[data-on-light]': { background: theme.maker.additive.shell.onRail },
  '&[data-kind="logo"] > img': { width: '76%', height: '70%', objectFit: 'contain' },
  '&[data-empty]': {
    ...theme.typography.caption,
    fontStyle: 'normal',
    color: theme.maker.text.secondary,
    background: 'none',
    border: `1.5px dashed ${theme.maker.border.bold}`,
  },
  [theme.breakpoints.down('sm')]: { width: 104, height: 78 },
}));
