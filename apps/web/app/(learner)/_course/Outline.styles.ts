'use client';

import { keyframes, styled, type Theme } from '@mui/material/styles';
import { WINDOW_TOP } from '@open-lms/maker-ui';
import { BUTTON_CORNER, GLASS_EDGE } from './tones';

/** Its lessons are one line each. On a short screen the player needs all of the width. */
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
  [CURRICULUM_BESIDE]: {
    // The same boxes with and without a list, so a playing video is never drawn again.
    '&:has(> nav)': {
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
  '& button': { borderRadius: BUTTON_CORNER },
  // Keep navigation below the player and its fallback link, including during rotation, and off the
  // questions after a course.
  '@media (width < 700px)': {
    '&:has(iframe, video, [data-film], [data-survey]) [data-in-reach]': {
      position: 'static',
      flex: '1 1 100%',
    },
  },
}));

export const GLASS = {
  background: 'var(--glass)',
  backdropFilter: 'blur(22px) saturate(1.35)',
  border: GLASS_EDGE,
};

/** Beside the player it stays in view and scrolls by itself: a course can hold 200 items. */
export const besidePlayer = (theme: Theme) => ({
  [CURRICULUM_BESIDE]: {
    position: 'sticky' as const,
    // Level with the player, below the way back.
    marginTop: BACK + theme.maker.space.md,
    top: `calc(${WINDOW_TOP} + ${theme.maker.space.md}px)`,
    maxHeight: `calc(100svh - ${WINDOW_TOP} - ${theme.maker.space.md * 2}px)`,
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
