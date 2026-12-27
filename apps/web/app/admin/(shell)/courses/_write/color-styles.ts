'use client';

import { styled } from '@mui/material/styles';
import { COARSE, ring, TARGET, TOUCH } from './write-styles';

const SIDE = 30;

export const Swatch = styled('button')(({ theme }) => {
  const { scale, text, border, surface } = theme.maker;
  const colors = { main: scale.teal['700'], accent: scale.gold['400'], gray: text.secondary };
  return {
    width: SIDE,
    height: SIDE,
    padding: 0,
    border: `1px solid ${border.default}`,
    borderRadius: 8,
    cursor: 'pointer',
    ...Object.fromEntries(
      Object.entries(colors).flatMap(([name, color]) => [
        [`&[data-name="${name}"]`, { background: color }],
        [
          `&[data-name="${name}"][data-kind="highlight"]`,
          { background: `color-mix(in srgb, ${color} 30%, ${surface.card})` },
        ],
      ]),
    ),
    '&[aria-pressed="true"]': { outline: `2px solid ${text.primary}`, outlineOffset: 2 },
    ...ring(theme),
    [COARSE]: { width: TOUCH, height: TOUCH },
  };
});

/** The browser's own way to choose any color. */
export const Own = styled('label')(({ theme }) => ({
  display: 'grid',
  placeItems: 'center',
  height: TARGET,
  '& > input': {
    width: 44,
    height: SIDE,
    padding: 2,
    border: `1px solid ${theme.maker.border.default}`,
    borderRadius: 8,
    background: theme.maker.surface.card,
    cursor: 'pointer',
    ...ring(theme),
    [COARSE]: { width: 56, height: TOUCH },
  },
  '&[data-on] > input': { outline: `2px solid ${theme.maker.text.primary}`, outlineOffset: 2 },
}));

export const End = styled('div')({ marginInlineStart: 'auto' });
