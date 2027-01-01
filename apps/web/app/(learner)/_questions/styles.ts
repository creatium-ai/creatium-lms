'use client';

import { styled } from '@mui/material/styles';
import { TEAL } from '../_course/tones';

/** One question, or what comes before and after them, on the sheet of the lesson. */
export const Part = styled('form')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr)',
  gap: theme.maker.space.lg,
  minWidth: 0,
  textAlign: 'start',
  color: theme.maker.text.primary,
  '& > button': { justifySelf: 'start' },
  [theme.breakpoints.down('sm')]: { '& > button': { justifySelf: 'stretch' } },
}));

/** It takes the focus when it is new, so that a screen reader goes on from there. */
export const Words = styled('h2')(({ theme }) => ({
  ...theme.typography.sectionTitle,
  margin: 0,
  color: 'inherit',
  whiteSpace: 'pre-line',
  overflowWrap: 'anywhere',
  '&:focus': { outline: 'none' },
}));

export const Quiet = styled('p')(({ theme }) => ({
  ...theme.typography.body,
  margin: 0,
  color: theme.maker.text.secondary,
}));

export const Several = styled('fieldset')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.md,
  minWidth: 0,
  margin: 0,
  padding: 0,
  border: 0,
}));

/** A label on the sheet, which can be dark. */
export const Prompt = styled('span')({ color: TEAL });

export const Problem = styled('p')(({ theme }) => ({
  ...theme.typography.bodySm,
  margin: 0,
  color: theme.maker.status.error.fg,
}));

/** The options once they were answered, each with what it was. */
export const Options = styled('ul')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.sm,
  margin: 0,
  padding: 0,
  listStyle: 'none',
  '& > li': { ...theme.typography.body, overflowWrap: 'anywhere' },
  '& > li[data-right]': { fontWeight: 600 },
  '& small': {
    ...theme.typography.bodySm,
    display: 'block',
    color: TEAL,
  },
}));

export const Said = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.xs,
  paddingTop: theme.maker.space.md,
  borderTop: '1px solid color-mix(in srgb, currentColor 14%, transparent)',
  '& > strong': { ...theme.typography.label, color: TEAL },
  '& > p': {
    ...theme.typography.body,
    margin: 0,
    whiteSpace: 'pre-line',
    overflowWrap: 'anywhere',
  },
}));
