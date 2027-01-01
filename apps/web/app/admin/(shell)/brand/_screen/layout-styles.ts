'use client';

import { styled } from '@mui/material/styles';

export const Fields = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
  gap: theme.maker.space.lg,
  alignItems: 'start',
  '@media (max-width: 700px)': { gridTemplateColumns: 'minmax(0, 1fr)' },
}));

export const Choices = styled('div')(({ theme }) => ({
  display: 'grid',
  justifyItems: 'start',
  gap: theme.maker.space.md,
}));

export const Choice = styled('div')(({ theme }) => ({
  ...theme.typography.bodySm,
  display: 'grid',
  justifyItems: 'start',
  gap: theme.maker.space.xs,
  color: theme.maker.text.primary,
}));

/** What is behind the pages, with a part of a lesson on it. */
export const Ground = styled('div')(({ theme }) => ({
  position: 'relative',
  isolation: 'isolate',
  overflow: 'hidden',
  boxSizing: 'border-box',
  minWidth: 0,
  padding: theme.maker.space.md,
  borderRadius: theme.maker.corner.controlLg,
  boxShadow: '0 0 0 1px #EFE7D8',
}));

/** A layer of its own: what mutes the picture must not mute the lesson on it. */
export const Behind = styled('div')({ position: 'absolute', inset: 0, zIndex: -1 });

export const Lesson = styled('div')(({ theme }) => ({
  padding: theme.maker.space.md,
  borderRadius: theme.maker.corner.controlLg,
  background: theme.maker.surface.card,
}));
