'use client';

import { styled } from '@mui/material/styles';
import { FILL, ON_FILL, ON_GOLD } from './tones';
import { fitsScreen, frameCorner } from './Video.styles';

const DISC = 'clamp(50px, 16vw, 84px)';
const DISC_NARROW = 44;
// The narrowest phones, where the marks on the picture come close to each other.
const NARROW = '@media (width < 360px)';
// Over a picture nobody chose the colors of, only a see-through white stays quiet on all of them.
const UNWATCHED = 'rgb(255 255 255 / 38%)';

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
const GOLD = 'var(--gold)';
const fills = {
  position: 'absolute' as const,
  inset: 0,
  width: WHOLE,
  height: WHOLE,
  objectFit: 'cover' as const,
};

/** The course's own picture. A theme that shows none of them leaves the plain dark card. */
export const CoursePicture = styled('img')({
  ...fills,
  objectPosition: '60% 40%',
  display: 'var(--course-picture, block)',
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
  background: 'linear-gradient(rgb(0 0 0 / 4%), rgb(0 0 0 / 22%))',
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
  '& svg': { width: '54%', height: '54%' },
  [NARROW]: { width: DISC_NARROW, height: DISC_NARROW },
  '&[data-solid] svg *': { fill: 'currentColor' },
});

/** A few words in a corner of the picture. The press goes through them. */
export const Tag = styled('span')(({ theme }) => ({
  ...theme.typography.label,
  position: 'absolute',
  display: 'inline-flex',
  alignItems: CENTER,
  gap: 6,
  padding: '5px 12px',
  fontVariantNumeric: 'tabular-nums',
  color: ON_FILL,
  background: FILL,
  borderRadius: 99,
  pointerEvents: 'none',
  [theme.breakpoints.down('sm')]: { ...theme.typography.caption, padding: '3px 9px' },
  '&[data-at="done"]': {
    top: 16,
    left: 16,
    color: ON_GOLD,
    background: GOLD,
  },
  '&[data-at="resume"]': { bottom: 18, left: 14 },
  '&[data-at="length"]': { bottom: 18, right: 14 },
  [NARROW]: { '&[data-at="resume"], &[data-at="length"]': { bottom: 11 } },
}));

export const Watched = styled('span')({
  position: 'absolute',
  inset: 'auto 0 0',
  height: 6,
  background: UNWATCHED,
  pointerEvents: 'none',
  '& > span': { display: 'block', height: WHOLE, background: GOLD },
});

/** One short line under the picture, which opens for the rest of the rule. */
export const Rule = styled('details')(({ theme }) => ({
  ...theme.typography.body,
  color: theme.maker.text.secondary,
  '& summary': {
    display: 'inline-flex',
    alignItems: CENTER,
    gap: 6,
    minHeight: 44,
    listStyle: 'none',
    cursor: 'pointer',
    borderRadius: theme.maker.corner.controlSm,
  },
  // The line on the picture says it too.
  [NARROW]: { '& summary span': { display: 'none' } },
  '& summary::-webkit-details-marker': { display: 'none' },
  '& summary:focus-visible': {
    outline: `2px solid ${theme.maker.border.focused}`,
    outlineOffset: 2,
  },
  '&[open] summary svg': { transform: 'rotate(180deg)' },
  '& p': { margin: 0 },
  [theme.breakpoints.down('sm')]: theme.typography.bodySm,
}));
