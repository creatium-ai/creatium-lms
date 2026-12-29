'use client';

import { styled } from '@mui/material/styles';
import { COARSE, ring, TOUCH } from './write-styles';

export const Cells = styled('div')<{ 'data-columns': number }>(({ 'data-columns': columns }) => ({
  display: 'grid',
  gridTemplateColumns: `repeat(${columns}, 26px)`,
  gap: 3,
  [COARSE]: { width: '100%', gridTemplateColumns: `repeat(${columns}, minmax(0, ${TOUCH}px))` },
}));

export const Cell = styled('button')(({ theme }) => ({
  aspectRatio: '1',
  padding: 0,
  border: `1px solid ${theme.maker.border.default}`,
  borderRadius: 4,
  background: theme.maker.surface.card,
  cursor: 'pointer',
  '&[data-in="true"]': {
    borderColor: theme.maker.scale.teal['700'],
    background: theme.maker.scale.teal['100'],
    '@media (forced-colors: active)': { background: 'Highlight' },
  },
  ...ring(theme),
}));
