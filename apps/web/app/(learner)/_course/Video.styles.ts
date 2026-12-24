'use client';

import { styled, type Theme } from '@mui/material/styles';
import { GLASS_EDGE } from './tones';

const WIDE = '16 / 9';
// An empty line for news takes no room, nor the gap above it. It stays there for a screen reader.
const silent = (gap: number) => ({
  '& > :is(p, [role="status"]):empty': { minHeight: 0, marginTop: -gap },
});

/**
 * As wide as the page allows, but never taller than what shows of the screen: a phone on its side
 * is short, and the theme's frame may cover a part of it.
 */
export const fitsScreen = (gap: number) => ({
  boxSizing: 'border-box' as const,
  width: '100%',
  maxWidth: `calc((100svh - ${gap * 2}px - var(--covered-bottom, 0px)) * ${WIDE})`,
  marginInline: 'auto',
  aspectRatio: WIDE,
});

/** The round corners of whatever the lesson is shown in. */
export const frameCorner = (theme: Theme) => ({
  borderRadius: 24,
  [theme.breakpoints.up('md')]: { borderRadius: 32 },
});

/** The glass frame of a lesson that is not playing: its words and buttons stand in the middle. */
export const restingFrame = (theme: Theme) => ({
  display: 'flex',
  flexDirection: 'column' as const,
  alignItems: 'center',
  justifyContent: 'center',
  gap: theme.maker.space.md,
  ...fitsScreen(theme.maker.space.md),
  padding: theme.maker.space.lg,
  textAlign: 'center' as const,
  background: 'var(--glass)',
  backdropFilter: 'blur(22px) saturate(1.35)',
  border: GLASS_EDGE,
  ...frameCorner(theme),
  ...silent(theme.maker.space.md),
  // The words are centered; how far the learner is reads from its start.
  '& > :has([role="progressbar"])': { width: 'min(100%, 420px)', textAlign: 'start' as const },
});

export const Stage = styled('div')(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  gap: theme.maker.space.md,
  minWidth: 0,
  ...silent(theme.maker.space.md),
}));

// The browser's own player and controls; the page adds nothing on top of it.
export const Video = styled('video')(({ theme }) => ({
  display: 'block',
  ...fitsScreen(theme.maker.space.md),
  scrollMarginBlock: theme.maker.space.md,
  ...frameCorner(theme),
  background: theme.maker.scale.ink['900'],
  '&[hidden]': { display: 'none' },
  '&:focus-visible': { outline: `2px solid ${theme.maker.border.focused}`, outlineOffset: 2 },
}));

export const CoverBox = styled('div')(({ theme }) => restingFrame(theme));

export const NewTabLink = styled('a')(({ theme }) => ({
  ...theme.typography.buttonMd,
  display: 'inline-flex',
  alignItems: 'center',
  minHeight: 44,
  color: theme.maker.border.focused,
  textDecoration: 'underline',
  textUnderlineOffset: 3,
  borderRadius: theme.maker.corner.controlSm,
  '&:focus-visible': { outline: `2px solid ${theme.maker.border.focused}`, outlineOffset: 2 },
}));

export const FocusRoot = styled('div')({ '&:focus': { outline: 'none' } });
