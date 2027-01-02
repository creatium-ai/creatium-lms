'use client';

import { styled } from '@mui/material/styles';
import { line } from '../_outline/outline-styles';

export const Note = styled('p')(({ theme }) => ({
  ...theme.typography.bodySm,
  margin: 0,
  color: theme.maker.text.secondary,
}));

export const List = styled('ul')(({ theme }) => ({
  ...theme.typography.bodySm,
  margin: 0,
  padding: 0,
  listStyle: 'none',
  '& > li': { padding: '14px 0 4px', overflowWrap: 'anywhere' },
  '& > li + li': { borderTop: line(theme) },
  '& h3': {
    ...theme.typography.body,
    margin: 0,
    fontWeight: theme.typography.fontWeightMedium,
    color: theme.maker.text.primary,
  },
  '& p': { margin: '2px 0 0', color: theme.maker.text.secondary, whiteSpace: 'pre-line' },
  '& p a': { color: theme.maker.text.link },
}));

export const Facts = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: '0 16px',
  color: theme.maker.text.secondary,
}));

export const RowWays = styled('span')({ display: 'flex', gap: 16, marginInlineStart: 'auto' });
