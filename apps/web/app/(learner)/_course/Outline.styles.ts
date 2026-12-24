'use client';

import { keyframes, styled, type Theme } from '@mui/material/styles';
import { GLASS_EDGE, TEAL } from './tones';

// Wide enough for the list beside the player: a big screen, or a phone on its side.
export const SIDE_BY_SIDE =
  '@media (min-width: 1100px), (min-width: 700px) and (max-height: 499.95px)';
/** Its lessons are one line each, so it needs less width. On a short screen the player needs all of it. */
export const CURRICULUM_BESIDE = '@media (min-width: 1000px) and (min-height: 500px)';
export const FROM_TABLET = '@media (width >= 700px)';
export const BELOW_TABLET = '@media (width < 700px)';

const ONE_COLUMN = 'minmax(0, 1fr)';
const FADE = 40;
const BACK = 44;
const ALONE = 960;
const goesOn = keyframes({ from: { maskSize: '100% 100%' } });

export const Split = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: ONE_COLUMN,
  gap: theme.maker.space.lg,
  minWidth: 0,
  // Without a list a player as wide as the page would push its own title off the screen.
  '&:not(:has(> nav))': { width: '100%', maxWidth: ALONE, marginInline: 'auto' },
  [SIDE_BY_SIDE]: {
    // The same boxes with and without a list, so a playing video is never drawn again.
    '&:has(> nav:not([data-curriculum]))': {
      gridTemplateColumns: 'minmax(0, 1fr) clamp(224px, 31%, 372px)',
      gap: 28,
      alignItems: 'start',
    },
  },
  [CURRICULUM_BESIDE]: {
    '&:has(> [data-curriculum])': {
      gridTemplateColumns: 'minmax(0, 1fr) clamp(224px, 33%, 372px)',
      gap: 28,
      alignItems: 'start',
    },
  },
}));

export const Column = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: ONE_COLUMN,
  gap: theme.maker.space.md,
  minWidth: 0,
  '& button': { borderRadius: 99 },
}));

export const GLASS = {
  background: 'var(--glass)',
  backdropFilter: 'blur(22px) saturate(1.35)',
  border: GLASS_EDGE,
};

/** Beside the player it stays in view and scrolls by itself: a course can hold 200 items. */
export const besidePlayer = (theme: Theme, where = SIDE_BY_SIDE) => ({
  [where]: {
    position: 'sticky' as const,
    // Level with the player, below the way back.
    marginTop: BACK + theme.maker.space.md,
    top: theme.maker.space.md,
    maxHeight: `calc(100svh - ${theme.maker.space.md * 2}px)`,
    overflowY: 'auto' as const,
    overscrollBehavior: 'contain',
    scrollbarWidth: 'thin' as const,
    // Fades at the bottom while it goes on below; a short list, or the end of one, does not.
    scrollPaddingBottom: FADE,
    maskImage: `linear-gradient(black calc(100% - ${FADE}px), transparent)`,
    maskRepeat: 'no-repeat',
    maskSize: `100% calc(100% + ${FADE}px)`,
    animation: `${goesOn} linear both`,
    animationTimeline: 'scroll(self)',
    animationRange: `calc(100% - ${FADE}px) 100%`,
  },
});

/** On a phone the list stands on the page itself; from a tablet up it is a sheet of glass. */
export const Panel = styled('nav')(({ theme }) => ({
  boxSizing: 'border-box',
  minWidth: 0,
  marginInline: -theme.maker.space.sm,
  [FROM_TABLET]: {
    marginInline: 0,
    padding: '24px 14px 16px',
    ...GLASS,
    borderRadius: 32,
  },
  ...besidePlayer(theme),
}));

export const Head = styled('div')(({ theme }) => ({
  position: 'relative',
  display: 'flex',
  alignItems: 'center',
  gap: theme.maker.space.md,
  padding: '0 12px 12px',
  [BELOW_TABLET]: { padding: '8px 12px' },
  '& h2': {
    margin: 0,
    fontSize: 19,
    fontWeight: 500,
    lineHeight: '24px',
    letterSpacing: '-0.03em',
    color: TEAL,
  },
  '& p': {
    ...theme.typography.body,
    margin: '2px 0 0',
    color: theme.maker.text.secondary,
    fontVariantNumeric: 'tabular-nums',
  },
}));

/** On a phone the list opens from its heading; anywhere wider it is always there. */
export const More = styled('button')(({ theme }) => ({
  display: 'none',
  [BELOW_TABLET]: {
    position: 'absolute',
    inset: 0,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'flex-end',
    padding: '0 12px',
    color: theme.maker.text.secondary,
    cursor: 'pointer',
    background: 'none',
    border: 0,
    borderRadius: 16,
    '&[aria-expanded="true"] svg': { rotate: '180deg' },
    '&:focus-visible': { outline: `2px solid ${theme.maker.border.focused}`, outlineOffset: -2 },
  },
}));

export const Modules = styled('div')({
  [BELOW_TABLET]: { '&[data-open="false"]': { display: 'none' } },
});

export const Items = styled('ul')({
  display: 'grid',
  gridTemplateColumns: ONE_COLUMN,
  gap: 2,
  margin: 0,
  padding: '0 0 8px',
  listStyle: 'none',
  '&[hidden]': { display: 'none' },
});
