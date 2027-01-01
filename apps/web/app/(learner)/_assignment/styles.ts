'use client';

import { styled } from '@mui/material/styles';
import { FILL, GLASS_EDGE, ON_FILL, TEAL } from '../_course/tones';

const LINE = '1px solid color-mix(in srgb, currentColor 14%, transparent)';

/** The parts of an assignment under each other, on the sheet of the lesson. */
export const Parts = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr)',
  gap: theme.maker.space.lg,
  minWidth: 0,
  textAlign: 'start',
  color: theme.maker.text.primary,
}));

/** What somebody wrote, with their own line breaks. */
export const Written = styled('p')(({ theme }) => ({
  ...theme.typography.body,
  margin: 0,
  whiteSpace: 'pre-wrap',
  overflowWrap: 'anywhere',
  '& a': { color: TEAL },
}));

export const Version = styled('section')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.sm,
  minWidth: 0,
  paddingTop: theme.maker.space.lg,
  borderTop: LINE,
  '& li > a': { color: TEAL },
}));

export const State = styled('h2')(({ theme }) => ({
  ...theme.typography.label,
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'baseline',
  gap: theme.maker.space.sm,
  margin: 0,
  color: TEAL,
  '&:focus': { outline: 'none' },
  '& > span': { ...theme.typography.bodySm, color: theme.maker.text.secondary },
}));

export const Comment = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.xs,
  padding: theme.maker.space.md,
  border: GLASS_EDGE,
  borderRadius: 'var(--corner, 12px)',
  '& > p:first-of-type': { ...theme.typography.label, margin: 0, color: TEAL },
}));

export const Form = styled('form')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.md,
  minWidth: 0,
  paddingTop: theme.maker.space.lg,
  borderTop: LINE,
  '& > button': { justifySelf: 'start' },
  // Room is dark: the chosen way stands out there too.
  '& [role="radio"]:not([aria-disabled="true"]) > [aria-hidden="true"]': {
    background: 'transparent',
    boxShadow: `inset 0 0 0 1px ${TEAL}`,
  },
  '& [role="radio"][aria-checked="true"]:not([aria-disabled="true"]) > [aria-hidden="true"]': {
    background: FILL,
    boxShadow: 'none',
    '&::after': { background: ON_FILL },
  },
  [theme.breakpoints.down('sm')]: { '& > button': { justifySelf: 'stretch' } },
}));

export const Files = styled('div')(({ theme }) => ({
  display: 'grid',
  justifyItems: 'start',
  gap: theme.maker.space.xs,
  minWidth: 0,
  '& a': { color: TEAL },
  '& > :empty': { display: 'none' },
}));

/** On the color of the sheet, which can be dark: it is a sentence, and not only red. */
export const Problem = styled('p')(({ theme }) => ({
  ...theme.typography.body,
  margin: 0,
  color: theme.maker.text.primary,
}));

/** A label on the sheet, which can be dark. */
export const Prompt = styled('span')({ color: TEAL });

export const Quiet = styled('p')(({ theme }) => ({
  ...theme.typography.body,
  margin: 0,
  color: theme.maker.text.secondary,
}));

export const Earlier = styled('details')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.md,
  minWidth: 0,
  '& > summary': {
    ...theme.typography.body,
    display: 'flex',
    alignItems: 'center',
    minHeight: 44,
    color: TEAL,
    cursor: 'pointer',
  },
  '& > section + section': { marginTop: theme.maker.space.lg },
}));
