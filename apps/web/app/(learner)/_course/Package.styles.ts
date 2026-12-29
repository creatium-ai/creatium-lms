'use client';

import { styled } from '@mui/material/styles';
import { BUTTON_CORNER, GLASS_EDGE } from './tones';

// A finger on the content scrolls the content, so some of the page always stays in reach.
const PAGE_LEFT_IN_VIEW = 160;
const LOWEST = 240;
const TALLEST = 900;
// What the theme's frame covers at the bottom, such as a tab bar.
const COVERED = 'var(--covered-bottom, 0px)';

export const Frame = styled('iframe')(({ theme }) => ({
  display: 'block',
  boxSizing: 'border-box',
  width: '100%',
  height: `clamp(${LOWEST}px, calc(100svh - ${PAGE_LEFT_IN_VIEW}px - ${COVERED}), ${TALLEST}px)`,
  scrollMarginBlock: theme.maker.space.md,
  border: GLASS_EDGE,
  // Less round than a video: content may have its own buttons in the corners.
  borderRadius: 20,
  // Content is made for a white page and seldom says so.
  background: theme.maker.scale.paper.white,
  colorScheme: 'light',
  '&:focus-visible': { outline: `2px solid ${theme.maker.border.focused}`, outlineOffset: 2 },
}));

export const FrameBox = styled('div')({ position: 'relative', minWidth: 0 });

/** Over the empty frame, so nothing moves when it goes; a finger goes through it. */
export const OverFrame = styled('div')(({ theme }) => ({
  position: 'absolute',
  inset: 0,
  display: 'grid',
  placeItems: 'center',
  padding: theme.maker.space.md,
  pointerEvents: 'none',
  '& > p': {
    ...theme.typography.body,
    margin: 0,
    paddingBlock: theme.maker.space.sm,
    paddingInline: theme.maker.space.md,
    borderRadius: 99,
    background: theme.maker.surface.inset,
    color: theme.maker.text.primary,
  },
}));

export const Bar = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  justifyContent: 'flex-end',
  gap: theme.maker.space.sm,
}));

/** A link in the look of the main button: only a real link opens a new tab without a doubt. */
export const OpenLink = styled('a')(({ theme }) => ({
  ...theme.typography.buttonMd,
  display: 'inline-flex',
  alignItems: 'center',
  minHeight: 44,
  paddingInline: theme.maker.space.lg,
  borderRadius: BUTTON_CORNER,
  background: theme.maker.surface.action,
  color: theme.maker.text.onAction,
  textDecoration: 'none',
  '&:hover': { textDecoration: 'underline' },
  '&:focus-visible': { outline: `2px solid ${theme.maker.border.focused}`, outlineOffset: 2 },
}));
