'use client';

import { styled } from '@mui/material/styles';
import { Frame } from '../_practice/Practice.styles';
import { fitsScreen, frameCorner } from './Video.styles';

/** The other site's page: as tall as a practice, or with a video's shape where it is one. */
export const EmbedFrame = styled(Frame)(({ theme }) => {
  const wide = { ...fitsScreen(theme.maker.space.md), height: 'auto' };
  return {
    ...frameCorner(theme),
    '&[data-wide]': { ...wide, [theme.breakpoints.down('sm')]: wide },
  };
});

export const Under = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: theme.maker.space.md,
}));
