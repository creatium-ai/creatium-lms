'use client';

import { styled } from '@mui/material/styles';
import { ShellLink } from '../../../_ui/parts';

export const ShowAll = styled('div')({ display: 'grid', justifyItems: 'center' });

/** The quiet way to the courses that open one thing of their own. */
export const Own = styled(ShellLink)(({ theme }) => ({
  ...theme.typography.bodySm,
  display: 'inline-flex',
  alignItems: 'center',
  justifySelf: 'start',
  minHeight: 32,
  marginTop: -20,
  color: theme.maker.text.secondary,
  textUnderlineOffset: 3,
  '&:hover': { color: theme.maker.text.primary },
  '&:focus-visible': { outline: `2px solid ${theme.maker.border.focused}`, outlineOffset: 2 },
  '@media (pointer: coarse)': { minHeight: 44 },
  [theme.breakpoints.down('md')]: { marginTop: -12 },
}));

/** A card and its menu beside it. On a phone the card is a row, which leaves room at its end. */
export const Cell = styled('li')(({ theme }) => ({
  position: 'relative',
  [theme.breakpoints.down('sm')]: { '&[data-menu] > :first-child': { paddingInlineEnd: 48 } },
}));

/** On the corner of the picture, or at the end of the row on a phone. */
export const CardMenu = styled('div')(({ theme }) => ({
  position: 'absolute',
  top: 18,
  insetInlineEnd: 18,
  display: 'grid',
  borderRadius: theme.maker.corner.pill,
  background: theme.maker.surface.card,
  [theme.breakpoints.down('sm')]: {
    top: '50%',
    insetInlineEnd: 0,
    transform: 'translateY(-50%)',
    background: 'none',
  },
}));

/** Below the bar at the top of a phone when it is scrolled to. */
export const Said = styled('div')({ scrollMarginTop: 96 });
