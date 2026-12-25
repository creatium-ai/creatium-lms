'use client';

import { styled } from '@mui/material/styles';

/** The colors, and at the other end what they give. On a phone one below the other. */
export const ColorRow = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'flex-start',
  justifyContent: 'space-between',
  gap: theme.maker.space.md,
  minWidth: 0,
}));

export const ColorName = styled('h3')(({ theme }) => ({
  ...theme.typography.body,
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: theme.maker.space.sm,
  minHeight: 26,
  margin: `0 0 ${theme.maker.space.xs}px`,
  color: theme.maker.text.primary,
}));

/** Between the logo and the color, which are in one card. */
export const Rule = styled('hr')(({ theme }) => ({
  margin: `${theme.maker.space.lg}px 0`,
  border: 0,
  borderTop: `1px solid ${theme.maker.border.default}`,
}));

export const Sample = styled('div')(({ theme }) => ({
  ...theme.typography.bodySm,
  display: 'flex',
  alignItems: 'center',
  gap: theme.maker.space.md,
  padding: `${theme.maker.space.sm}px ${theme.maker.space.md}px`,
  borderRadius: theme.maker.corner.controlLg,
  border: `1px solid ${theme.maker.border.default}`,
  background: theme.maker.surface.card,
  // It is there to show a color, so it keeps it where the system draws all others its own way.
  forcedColorAdjust: 'none',
  '& > i': {
    padding: '9px 18px',
    borderRadius: theme.maker.corner.controlMd,
    border: '1px solid transparent',
    fontStyle: 'normal',
    fontWeight: 600,
  },
  '& > u': { textUnderlineOffset: 3 },
}));
