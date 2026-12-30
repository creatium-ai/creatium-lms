'use client';

import { styled } from '@mui/material/styles';
import { FILL, TEAL } from './tones';
import { fitsScreen, frameCorner } from '../../_ui/ContentFrame';

const DISC = 'clamp(50px, 16vw, 84px)';
// Over a picture nobody chose the colors of, only a see-through white stays quiet on all of them.
const UNWATCHED = 'rgb(255 255 255 / 34%)';
const PAPER = 'var(--glass-solid, #fff)';
const DARK = '12 52 57';

/** The place the video will play in: as large as the player that takes it over. */
export const CoverFrame = styled('div')(({ theme }) => ({
  position: 'relative',
  overflow: 'hidden',
  isolation: 'isolate',
  ...fitsScreen(theme.maker.space.md),
  ...frameCorner(theme),
  background: theme.maker.scale.ink['900'],
  // Among words it is as round as their pictures, with its button in the corner, off any face.
  '&[data-in-page]': {
    borderRadius: 16,
    '& > button': { zIndex: 1, placeItems: 'end', padding: 16 },
    '& > button > span': { width: 52, height: 52 },
    '& > div': { minHeight: 84, paddingBlock: '32px 16px', paddingInlineEnd: 88 },
    '& > div > :last-child': { marginInlineStart: 0 },
    // On a phone the progress stands under the name, so a long name leaves it its room.
    [theme.breakpoints.down('sm')]: {
      '& > div': { flexWrap: 'wrap', rowGap: 8 },
      '& > div > b': {
        display: '-webkit-box',
        flex: '1 1 100%',
        overflow: 'hidden',
        WebkitBoxOrient: 'vertical',
        WebkitLineClamp: 2,
      },
    },
  },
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
  color: TEAL,
  background: PAPER,
  borderRadius: '50%',
  '& svg': { width: '46%', height: '46%' },
  '&[data-solid] svg *': { fill: 'currentColor' },
});

/** In the corner once it is done. The press goes through it. */
export const Tag = styled('span')(({ theme }) => ({
  ...theme.typography.label,
  position: 'absolute',
  top: 16,
  left: 16,
  display: 'inline-flex',
  alignItems: CENTER,
  gap: 6,
  padding: '5px 12px',
  color: TEAL,
  background: PAPER,
  borderRadius: 99,
  pointerEvents: 'none',
  [theme.breakpoints.down('sm')]: {
    ...theme.typography.caption,
    top: 10,
    left: 10,
    padding: '3px 9px',
  },
}));

/** What the picture stands for, where nothing else around it says so. */
export const CoverName = styled('b')(({ theme }) => ({
  fontSize: 20,
  fontWeight: 500,
  lineHeight: 1.25,
  overflowWrap: 'anywhere',
  [theme.breakpoints.down('sm')]: { fontSize: 16 },
}));

/** Along the bottom of the picture: where it goes on, how far it is and how long it takes. */
export const Foot = styled('div')(({ theme }) => ({
  ...theme.typography.body,
  position: 'absolute',
  inset: 'auto 0 0',
  display: 'flex',
  alignItems: CENTER,
  gap: 14,
  padding: '56px 24px 20px',
  fontVariantNumeric: 'tabular-nums',
  color: '#fff',
  background: `linear-gradient(transparent, rgb(${DARK} / 76%) 62%, rgb(${DARK} / 88%))`,
  pointerEvents: 'none',
  '& > :last-child': { marginInlineStart: 'auto' },
  [theme.breakpoints.down('sm')]: {
    ...theme.typography.caption,
    gap: 10,
    padding: '32px 14px 10px',
  },
}));

export const Watched = styled('span')({
  flex: 1,
  height: 5,
  overflow: 'hidden',
  background: UNWATCHED,
  borderRadius: 5,
  '& > span': { display: 'block', height: WHOLE, background: 'var(--gold-soft)', borderRadius: 5 },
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
  '@media (width < 360px)': { '& summary span': { display: 'none' } },
  '& summary::-webkit-details-marker': { display: 'none' },
  '& summary:focus-visible': {
    outline: `2px solid ${theme.maker.border.focused}`,
    outlineOffset: 2,
  },
  '&[open] summary svg': { transform: 'rotate(180deg)' },
  '& p': { margin: 0 },
  [theme.breakpoints.down('sm')]: theme.typography.bodySm,
}));
