'use client';

import { keyframes, styled, type Theme } from '@mui/material/styles';
import { GLASS_EDGE } from './tones';

/** Its lessons are one line each. On a short screen the player needs all of the width. */
export const CURRICULUM_BESIDE = '@media (min-width: 1000px) and (min-height: 500px)';
export const FROM_TABLET = '@media (width >= 700px)';
export const BELOW_TABLET = '@media (width < 700px)';

const ONE_COLUMN = 'minmax(0, 1fr)';
const FADE = 40;
/** The way back and the room under it. */
const ABOVE_PLAYER = 40;
const ALONE = 960;
const GAP = 24;
const PHONE_GAP = 16;
/** The least room between the menu and the way back, and under the player. */
const CLEAR = 48;
const goesOn = keyframes({ from: { maskSize: '100% 100%' } });

/** The lesson page of a light theme: clear white glass, and the corners of its stage and buttons. */
const SURFACE = {
  '--glass': 'linear-gradient(rgb(255 255 255 / 92%), rgb(255 255 255 / 28%))',
  '--glass-edge': '#fff',
  '--stage-corner': '24px',
};

export const Split = styled('div')({
  ...SURFACE,
  display: 'grid',
  gridTemplateColumns: ONE_COLUMN,
  gap: GAP,
  minWidth: 0,
  marginBlock: CLEAR,
  // Without a list a player as wide as the page would push its own title off the screen.
  '&:not(:has(> * > nav))': { width: '100%', maxWidth: ALONE, marginInline: 'auto' },
  [BELOW_TABLET]: { '--stage-corner': '20px', gap: PHONE_GAP, marginBlock: '10px 24px' },
  [CURRICULUM_BESIDE]: {
    // The same boxes with and without a list, so a playing video is never drawn again.
    '&:has(> * > nav)': {
      gridTemplateColumns: 'minmax(0, 1fr) clamp(280px, 30%, 344px)',
      // The player and its title are in the middle of what the window has left. The list reaches
      // into the room below them and has no say in it, so opening a module moves nothing.
      gridTemplateRows: `minmax(${CLEAR}px, 1fr) auto minmax(${CLEAR}px, 1fr)`,
      rowGap: 0,
      flex: '1 0 auto',
      alignItems: 'start',
      marginBlock: 0,
      '& > *': { gridRow: 2 },
    },
  },
});

export const Column = styled('div')({
  display: 'grid',
  gridTemplateColumns: ONE_COLUMN,
  gap: GAP,
  minWidth: 0,
  '& :is(button, a[target])': { borderRadius: 10 },
  // The corner of the stage says it already. It is still read out.
  '&:has([data-completed-tag]) [data-quiet]': {
    position: 'absolute',
    width: 1,
    height: 1,
    overflow: 'hidden',
    clipPath: 'inset(50%)',
  },
  [BELOW_TABLET]: {
    gap: PHONE_GAP,
    // Keep navigation below what plays and its fallback link, including during rotation.
    '&:has(iframe, video[controls]) [data-in-reach]': {
      position: 'static',
      marginTop: 8,
      padding: 0,
      background: 'none',
      '&::before': { content: 'none' },
    },
  },
});

/** The room of the list. It takes what the player leaves, so a long list never makes the page longer. */
export const ListRoom = styled('div')({
  minWidth: 0,
  [CURRICULUM_BESIDE]: {
    '&&': { gridRow: '2 / -1' },
    boxSizing: 'border-box',
    alignSelf: 'stretch',
    contain: 'size',
    // Level with the player, below the way back.
    paddingBlock: `${ABOVE_PLAYER}px ${GAP}px`,
  },
});

export const GLASS = { background: 'var(--glass)', border: GLASS_EDGE };

/** Beside the player it stays in view and scrolls by itself: a course can hold 200 items. */
export const besidePlayer = (theme: Theme) => ({
  [CURRICULUM_BESIDE]: {
    position: 'sticky' as const,
    top: theme.maker.space.md,
    maxHeight: `min(100%, 100svh - ${theme.maker.space.md * 2}px)`,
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
