'use client';

import { styled } from '@mui/material/styles';

// A finger on the frame scrolls what is inside it, so some of the page always stays in reach.
const PAGE_LEFT_IN_VIEW = 96;
const LOWEST = 240;
// What the theme's frame covers at the bottom, such as a tab bar.
const ROOM = `calc(100svh - ${PAGE_LEFT_IN_VIEW}px - var(--covered-bottom, 0px))`;
const fitted = (height: string): string => `max(${LOWEST}px, min(${height}, ${ROOM}))`;

export const Stage = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.md,
  minWidth: 0,
}));

/** The other site's page. Nearly the whole screen on a phone, where a call needs the room. */
export const Frame = styled('iframe')(({ theme }) => ({
  display: 'block',
  boxSizing: 'border-box',
  width: '100%',
  height: fitted('clamp(420px, 76svh, 760px)'),
  scrollMarginBlock: theme.maker.space.md,
  border: 0,
  borderRadius: theme.maker.corner.container,
  // A page that sets no color of its own is dark words on white, as in a browser tab.
  background: theme.maker.scale.paper.white,
  colorScheme: 'light',
  [theme.breakpoints.down('sm')]: { height: fitted('82svh') },
  '&:focus-visible': { outline: `2px solid ${theme.maker.border.focused}`, outlineOffset: 2 },
}));

export const Bar = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: theme.maker.space.sm,
}));

export const Outcome = styled('p')(({ theme }) => ({
  ...theme.typography.body,
  margin: 0,
  color: theme.maker.text.primary,
}));
