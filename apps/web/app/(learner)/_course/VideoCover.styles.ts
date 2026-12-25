'use client';

import { styled } from '@mui/material/styles';
import { BELOW_TABLET } from './Outline.styles';
import { FILL, GOLD, ON_GOLD, ON_TEAL, TEAL, tealAt } from './tones';
import { fitsScreen, frameCorner } from '../../_ui/ContentFrame';

const DISC = 'clamp(50px, 15vw, 72px)';
const LINE = 5;
const PHONE_LINE = 4;

/** The place the video will play in: as large as the player that takes it over. */
export const CoverFrame = styled('div')(({ theme }) => ({
  position: 'relative',
  overflow: 'hidden',
  isolation: 'isolate',
  ...fitsScreen(theme.maker.space.md),
  ...frameCorner(theme),
  background: theme.maker.scale.ink['900'],
  '&:has(button:focus-visible)': { outline: `3px solid ${FILL}`, outlineOffset: 3 },
}));

const WHOLE = '100%';
const CENTER = 'center';
const fills = {
  position: 'absolute' as const,
  inset: 0,
  width: WHOLE,
  height: WHOLE,
  objectFit: 'cover' as const,
};

/** The course's own picture. */
export const CoursePicture = styled('img')({
  ...fills,
  objectPosition: '60% 40%',
  // Behind a frame of the video on its way: seen only when that takes long.
  '&[data-waiting]': { animation: 'course-picture-in 200ms 1500ms backwards' },
  '@keyframes course-picture-in': { from: { opacity: 0 } },
});

export const Still = styled('video')({
  ...fills,
  opacity: 0,
  '&[data-shown]': { opacity: 1 },
  '@media (prefers-reduced-motion: no-preference)': { transition: 'opacity 200ms' },
});

/** All of the picture is one button. */
export const PlayArea = styled('button')({
  // Twice, because the page gives every button in it corners of their own.
  '&&': { borderRadius: 0 },
  position: 'absolute',
  inset: 0,
  display: 'grid',
  placeItems: CENTER,
  padding: 0,
  color: 'inherit',
  background: 'none',
  border: 0,
  cursor: 'pointer',
  outline: 'none',
  '&[aria-disabled="true"]': { cursor: 'progress' },
  '@media (prefers-reduced-motion: no-preference)': {
    '& > span': { transition: 'transform 160ms' },
    '&:hover > span': { transform: 'scale(1.06)' },
  },
});

export const Disc = styled('span')({
  display: 'grid',
  placeItems: CENTER,
  width: DISC,
  height: DISC,
  color: ON_GOLD,
  background: GOLD,
  borderRadius: '50%',
  '& svg': { width: '43%', height: '43%' },
  '&[data-solid] svg': { width: '47.6%', height: '47.6%' },
  '&[data-solid] svg *': { fill: 'currentColor', stroke: 'none' },
});

/** Over the picture, at its bottom. The press goes through it. */
export const Tag = styled('span')({
  position: 'absolute',
  bottom: 18,
  left: 18,
  display: 'flex',
  alignItems: CENTER,
  height: 28,
  padding: '0 11px',
  fontSize: 12.5,
  fontWeight: 500,
  lineHeight: '22px',
  letterSpacing: 0,
  fontVariantNumeric: 'tabular-nums',
  color: ON_TEAL,
  background: tealAt(92),
  borderRadius: 8,
  pointerEvents: 'none',
  '&[data-end]': { right: 18, left: 'auto' },
  [BELOW_TABLET]: {
    bottom: 16,
    left: 12,
    height: 26,
    padding: '0 10px',
    fontSize: 12.5,
    '&[data-end]': { right: 12 },
  },
});

/** Along the whole bottom edge of the picture. */
export const Watched = styled('span')({
  position: 'absolute',
  inset: 'auto 0 0',
  height: LINE,
  background: TEAL,
  pointerEvents: 'none',
  '& > span': { display: 'block', height: WHOLE, background: GOLD },
  [BELOW_TABLET]: { height: PHONE_LINE },
});
