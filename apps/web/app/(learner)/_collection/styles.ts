'use client';

import { styled } from '@mui/material/styles';
import { TEAL } from '../_course/tones';

const LINE = '1px solid color-mix(in srgb, currentColor 14%, transparent)';

/** The parts of a collection under each other, on the sheet of the lesson. */
export const Parts = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr)',
  gap: theme.maker.space.lg,
  minWidth: 0,
  textAlign: 'start',
  color: theme.maker.text.primary,
}));

export const Start = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.sm,
  '& > button': { justifySelf: 'start', marginTop: theme.maker.space.sm },
  [theme.breakpoints.down('sm')]: { '& > button': { justifySelf: 'stretch' } },
}));

export const Line = styled('p')(({ theme }) => ({ ...theme.typography.body, margin: 0 }));

export const About = styled(Line)({ whiteSpace: 'pre-line', overflowWrap: 'anywhere' });

export const Quiet = styled(Line)(({ theme }) => ({ color: theme.maker.text.secondary }));

export const Form = styled('form')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.md,
  minWidth: 0,
}));

/** A heading or a label on the sheet, which can be dark. */
export const Title = styled('h2')(({ theme }) => ({
  ...theme.typography.h4,
  margin: 0,
  color: TEAL,
  '&:focus': { outline: 'none' },
}));
export const Prompt = styled('span')({ color: TEAL });

export const Buttons = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  gap: theme.maker.space.sm,
}));

export const List = styled('ul')({
  display: 'grid',
  margin: 0,
  listStyle: 'none',
  // Twice, as a theme can give each list on a written page room at its start.
  '&&': { padding: 0 },
});

export const Entry = styled('li')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.sm,
  minWidth: 0,
  paddingBlock: theme.maker.space.lg,
  borderTop: LINE,
}));

export const Who = styled('p')(({ theme }) => ({
  ...theme.typography.label,
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'baseline',
  gap: theme.maker.space.sm,
  margin: 0,
  color: TEAL,
  overflowWrap: 'anywhere',
  '& > span': { ...theme.typography.bodySm, color: theme.maker.text.secondary },
}));

/** The fields of one entry: each name above what was filled in. */
export const Answers = styled('dl')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.sm,
  margin: 0,
  minWidth: 0,
  '& dt': { ...theme.typography.bodySm, color: theme.maker.text.secondary },
  '& dd': {
    ...theme.typography.body,
    margin: 0,
    whiteSpace: 'pre-wrap',
    overflowWrap: 'anywhere',
  },
  '& a': { color: TEAL },
}));
