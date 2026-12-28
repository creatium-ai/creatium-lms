'use client';

import { styled } from '@mui/material/styles';
import { contrastRatio } from '@open-lms/maker-ui/colors';
import { NARROWEST_CONTENT, ROOMY_CONTENT } from '../../../_list/styles';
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
  gridAutoRows: '1fr',
  '&[data-busy="true"]': FADED,
  [NARROWEST_CONTENT]: { gap: theme.maker.space.xs },
  [ROOMY_CONTENT]: {
    gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
    gap: theme.maker.space.md,
  },
}));

export const FigureCard = styled(Card)(({ theme }) => {
  const { additive, corner, scale, space, surface, text } = theme.maker;
  const gold = additive.designColour.goldSheen.bottom;
  // A company's accent may be too dark on the lightest end of its gradient.
  const label = contrastRatio(gold, scale.teal['600']) >= 4.5 ? gold : text.onAction;
  return {
    ...summaryCard(theme),
    gap: space.xs,
    borderRadius: corner.container,
    background: surface.card,
    overflowWrap: 'anywhere',
    [NARROWEST_CONTENT]: { paddingInline: space.xs },
    [WIDE]: { gap: space.sm, paddingBlock: theme.spacing(5), paddingInline: space.lg },
    '&:first-of-type': {
      ...filledCard(theme),
      '& > dt': { color: label },
      '& small': { color: 'inherit' },
    },
  };
});

export const Label = styled('dt')(({ theme }) => ({
  ...theme.typography.label,
  color: theme.maker.text.secondary,
}));

/** Keep the whole note beside the number until it needs a line of its own. */
export const Reading = styled('dd')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'baseline',
  columnGap: theme.maker.space.xs,
  margin: 0,
}));

export const Value = styled('span')(({ theme }) => ({
  ...theme.typography.pageTitle,
  [theme.breakpoints.down('md')]: theme.maker.additive.shell.pageTitleCompact,
}));

export const Note = styled('small')(({ theme }) => ({
  ...theme.typography.caption,
  color: theme.maker.text.secondary,
  '&[data-more="true"]': {
    color: theme.maker.text.link,
    fontWeight: theme.typography.fontWeightMedium,
  },
}));

export const WhatCounts = styled('p')(({ theme }) => ({
  ...theme.typography.bodySm,
  margin: 0,
  maxWidth: 720,
  color: theme.maker.text.secondary,
}));
