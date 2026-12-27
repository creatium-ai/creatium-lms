'use client';

import { styled } from '@mui/material/styles';
import { Card } from '../../../_ui/parts';
import { filledCard, summaryCard, summaryRow } from '../../../_ui/summary-card';
import { FADED, WIDE } from './styles';

/** The figures and the chart under them, as far apart as the page's own blocks. */
export const Learning = styled('section')({ display: 'grid', gap: 'inherit', minWidth: 0 });

/** The figures with the line on what is counted close under them, since it is about them. */
export const Counted = styled('div')({ minWidth: 0 });

/** Four in a row, or two and two. */
export const Figures = styled('dl')(({ theme }) => ({
  ...summaryRow(theme),
  '&[data-busy="true"]': FADED,
  [WIDE]: { gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: theme.maker.space.md },
}));

export const FigureCard = styled(Card)(({ theme }) => ({
  ...summaryCard(theme),
  '&:first-of-type': filledCard(theme),
}));

export const Label = styled('dt')(({ theme }) => ({
  ...theme.typography.bodySm,
  color: theme.maker.text.secondary,
}));

/** The number stands over its name; the name still comes first for a screen reader. */
export const Value = styled('dd')(({ theme }) => ({
  ...theme.typography.statValue,
  order: -1,
  margin: 0,
}));

export const Note = styled('dd')(({ theme }) => ({
  ...theme.typography.caption,
  margin: 0,
  color: theme.maker.text.secondary,
}));

export const WhatCounts = styled('p')(({ theme }) => ({
  ...theme.typography.bodySm,
  margin: 0,
  maxWidth: 720,
  color: theme.maker.text.secondary,
}));
