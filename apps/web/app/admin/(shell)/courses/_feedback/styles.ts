'use client';

import { styled } from '@mui/material/styles';
import { SectionCard } from '@open-lms/maker-ui';

export const Card = styled(SectionCard)(({ theme }) => ({
  backgroundColor: theme.palette.common.white,
  '& button:not([role="switch"])': { borderRadius: theme.maker.corner.controlMd },
  '& button[role="combobox"]:not(:disabled)': { backgroundColor: theme.palette.common.white },
}));

const ONE_COLUMN = 'minmax(0, 1fr)';

export const SoFar = styled('p')(({ theme }) => ({
  ...theme.typography.body,
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'baseline',
  gap: theme.maker.space.md,
  margin: '10px 0 0',
}));

export const Stack = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: ONE_COLUMN,
  gap: theme.maker.space.lg,
  minWidth: 0,
}));

/** One question of the form. The first has the switch above it, so each has a line over it. */
export const Question = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr) auto',
  gap: theme.maker.space.md,
  alignItems: 'end',
  minWidth: 0,
  paddingTop: theme.maker.space.lg,
  borderTop: `1px solid ${theme.maker.border.default}`,
  '& > [data-whole]': { gridColumn: '1 / -1' },
}));

/** What is asked, and beside it how it is answered. One under the other on a phone. */
export const Pair = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr) 200px',
  gap: theme.maker.space.md,
  alignItems: 'start',
  minWidth: 0,
  [theme.breakpoints.down('sm')]: { gridTemplateColumns: ONE_COLUMN },
}));

export const Row = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: theme.maker.space.md,
}));

/** Left out on a phone, where the label says enough. A screen reader still has it. */
export const Hint = styled('span')(({ theme }) => ({
  [theme.breakpoints.down('sm')]: { display: 'none' },
}));

export const Said = styled('span')(({ theme }) => ({
  ...theme.typography.bodySm,
  color: theme.maker.text.secondary,
}));

export const Result = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: ONE_COLUMN,
  gap: theme.maker.space.sm,
  minWidth: 0,
  overflowWrap: 'anywhere',
  '&:not(:first-of-type)': {
    paddingTop: theme.maker.space.lg,
    borderTop: `1px solid ${theme.maker.border.default}`,
  },
  '& h3': { ...theme.typography.label, margin: 0 },
  '& p': { ...theme.typography.body, margin: 0 },
  '& p b': { fontWeight: theme.typography.fontWeightMedium },
}));

export const Counts = styled('dl')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.sm,
  margin: 0,
  '& > div': {
    ...theme.typography.body,
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr) minmax(60px, 40%) 3ch',
    gap: theme.maker.space.md,
    alignItems: 'center',
  },
  '& dd': { margin: 0, textAlign: 'end', fontVariantNumeric: 'tabular-nums' },
}));

/** One half of the window that reviews the saved settings. */
export const Part = styled('section')(({ theme }) => ({
  ...theme.typography.body,
  display: 'grid',
  gridTemplateColumns: ONE_COLUMN,
  gap: theme.maker.space.sm,
  minWidth: 0,
  overflowWrap: 'anywhere',
  '& h3': { ...theme.typography.label, margin: 0 },
  '& p': { margin: 0 },
  '& ul, & ol': {
    display: 'grid',
    gap: theme.maker.space.sm,
    margin: 0,
    paddingInlineStart: theme.maker.space.lg,
  },
  '& small': {
    ...theme.typography.caption,
    display: 'block',
    color: theme.maker.text.secondary,
  },
}));

export const Texts = styled('ul')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.md,
  margin: 0,
  padding: 0,
  listStyle: 'none',
  '& > li': { ...theme.typography.body, minWidth: 0, whiteSpace: 'pre-line' },
  '& small': {
    ...theme.typography.caption,
    display: 'block',
    color: theme.maker.text.secondary,
  },
}));
