'use client';

import { styled, type Theme } from '@mui/material/styles';

const WIDE = '16 / 9';
const COVERED = 'var(--covered-bottom, 0px)';

/** Keep space to scroll the host page, even when the activity captures touch. */
const activityHeight = `clamp(240px, 100svh - clamp(96px, 15svh, 128px) - ${COVERED}, 960px)`;

export const fitsScreen = (gap: number) => ({
  boxSizing: 'border-box' as const,
  minWidth: 0,
  width: '100%',
  maxWidth: `max(0px, (100svh - ${gap * 2}px - ${COVERED}) * ${WIDE})`,
  marginInline: 'auto',
  aspectRatio: WIDE,
});

/** A page can name one corner for all sizes, as `--stage-corner`. */
export const frameCorner = (theme: Theme) => ({
  borderRadius: 'var(--stage-corner, 24px)',
  [theme.breakpoints.up('md')]: { borderRadius: 'var(--stage-corner, 32px)' },
});

/** Presentation only. Each player owns its launch, origin policy, permissions and progress. */
export const ContentFrame = styled('iframe')(({ theme }) => ({
  display: 'block',
  boxSizing: 'border-box',
  minWidth: 0,
  width: '100%',
  height: activityHeight,
  scrollMarginBlock: theme.maker.space.md,
  border: 0,
  borderRadius: theme.maker.corner.container,
  background: theme.maker.scale.paper.white,
  colorScheme: 'light',
  // Leave room for the dialog title, outer gutters and new-tab link.
  '&[data-preview]': { height: 'clamp(240px, 100svh - clamp(152px, 21svh, 210px), 960px)' },
  '&[data-wide]': { ...fitsScreen(theme.maker.space.md), height: 'auto' },
  '&:focus-visible': { outline: `2px solid ${theme.maker.border.focused}`, outlineOffset: 2 },
  '&:fullscreen': { width: '100%', height: '100%', maxWidth: 'none', borderRadius: 0 },
}));
