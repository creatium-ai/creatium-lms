'use client';

import MuiCard from '@mui/material/Card';
import { styled } from '@mui/material/styles';
import { ShellLink } from '../../../_ui/parts';
import { filledCard, summaryCard, summaryRow } from '../../../_ui/summary-card';
import { ROOMY } from './styles';

/** All in one row; two and two where that is narrow. */
export const Cards = styled('ul')(({ theme }) => ({
  ...summaryRow(theme),
  listStyle: 'none',
  [ROOMY]: {
    gridTemplateColumns: 'none',
    gridAutoFlow: 'column',
    gridAutoColumns: 'minmax(0, 1fr)',
  },
}));

export const RoleCard = styled(MuiCard)(({ theme }) => ({
  minWidth: 0,
  overflow: 'hidden',
  '&:has(> [aria-current])': {
    ...filledCard(theme),
    // Forced colors drop the fill, which is all that told the picked one apart.
    '@media (forced-colors: active)': { border: '3px solid Highlight' },
  },
})) as typeof MuiCard;

export const Pick = styled(ShellLink)(({ theme }) => ({
  ...summaryCard(theme),
  minHeight: 64,
  borderRadius: 'inherit',
  textDecoration: 'none',
  '&:focus-visible': { outline: '2px solid currentColor', outlineOffset: -6 },
}));

export const Name = styled('span')(({ theme }) => ({
  ...theme.typography.cardTitle,
  overflowWrap: 'anywhere',
}));

export const Count = styled('span')(({ theme }) => ({
  ...theme.typography.caption,
  color: theme.maker.text.secondary,
  '[aria-current] > &': { color: 'inherit' },
}));
