'use client';

import { styled } from '@mui/material/styles';
import { GLASS_EDGE } from './tones';
import { frameCorner } from '../../_ui/ContentFrame';

/** The page itself: a sheet in the lesson's glass, with a line length that is easy to read. */
export const Sheet = styled('article')(({ theme }) => ({
  boxSizing: 'border-box',
  minWidth: 0,
  padding: '44px clamp(22px, 6%, 72px)',
  background: 'var(--glass)',
  backdropFilter: 'blur(22px) saturate(1.35)',
  border: GLASS_EDGE,
  ...frameCorner(theme),
  '& > *': { maxWidth: 720, marginInline: 'auto' },
  // The frame is a panel already, so the page does not draw a second one in it.
  '&[data-framed]': { background: 'none', backdropFilter: 'none', border: 0, borderRadius: 0 },
  [theme.breakpoints.down('sm')]: { padding: '26px 20px' },
}));

export const Finish = styled('div')({ display: 'grid', justifyItems: 'center' });

/** Where a theme shows the lesson in a frame, nothing else on the screen says what it is called. */
export const FrameTitle = styled('p')(({ theme }) => ({
  marginBlock: '0 20px',
  fontSize: 30,
  fontWeight: 500,
  lineHeight: 1.25,
  color: theme.maker.text.primary,
  overflowWrap: 'anywhere',
  [theme.breakpoints.down('sm')]: { fontSize: 26 },
}));
