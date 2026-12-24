'use client';

import { styled } from '@mui/material/styles';
import { Card } from '../../../_ui/parts';
import { FADED, WIDE } from './styles';

/** The figures and the chart under them, as far apart as the page's own blocks. */
export const Learning = styled('section')({ display: 'grid', gap: 'inherit', minWidth: 0 });

/** One row; on a phone the first has a line of its own and the rest stand in pairs. */
export const Figures = styled('dl')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
  gap: theme.maker.space.sm,
  margin: 0,
  '&[data-busy="true"]': FADED,
  '& > :first-of-type, & > :last-of-type': { gridColumn: '1 / -1' },
  [WIDE]: {
    gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
    gap: theme.maker.space.md,
    '& > :first-of-type, & > :last-of-type': { gridColumn: 'auto' },
  },
}));

export const FigureCard = styled(Card)(({ theme }) => {
  const { scale, border } = theme.maker;
  return {
    position: 'relative',
    // The number stands over its name; the name still comes first for a screen reader.
    display: 'flex',
    flexDirection: 'column-reverse',
    justifyContent: 'flex-end',
    gap: 2,
    padding: '18px 22px',
    color: scale.teal['700'],
    '&:focus-visible': { outline: `2px solid ${border.focused}`, outlineOffset: 2 },
    '&:first-of-type': {
      borderColor: border.onDark,
      backgroundImage: `linear-gradient(150deg, ${scale.teal['600']} 0%, ${scale.teal['800']} 50%, ${scale.teal['900']} 100%)`,
      color: scale.paper['50'],
      '& > dt': { color: 'inherit' },
    },
  };
});

export const Label = styled('dt')(({ theme }) => ({
  ...theme.typography.bodySm,
  color: theme.maker.text.secondary,
}));

export const Value = styled('dd')(({ theme }) => ({
  ...theme.typography.statValue,
  margin: 0,
  fontSize: 32,
  lineHeight: 1.15,
  fontVariantNumeric: 'tabular-nums',
  [theme.breakpoints.down('md')]: { fontSize: 28 },
}));

/** What the figures count, under them. A phone leaves it out: see `pageLead` in the look. */
export const WhatCounts = styled('p')(({ theme }) => ({
  ...theme.typography.bodySm,
  margin: 0,
  color: theme.maker.text.secondary,
  [theme.breakpoints.down('md')]: { display: 'none' },
}));
