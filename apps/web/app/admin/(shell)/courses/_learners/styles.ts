'use client';

import { styled } from '@mui/material/styles';
import { WARNING } from '../../../../_brand/warning';

/** The learners. It takes focus after a page change, so it has no outline of its own. */
export const Stack = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.md,
  minWidth: 0,
  '&:focus': { outline: 'none' },
}));

/** No gap for a message that is not there. */
export const Section = styled('section')(({ theme }) => ({
  minWidth: 0,
  '& > :not(:empty) + *': { marginTop: theme.maker.space.md },
}));

/** Who the list is of, and enrolling where the page has no picture to offer it on. */
export const Head = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  justifyContent: 'flex-end',
  gap: theme.maker.space.sm,
  [theme.breakpoints.down('sm')]: { '& > button': { flex: 1, minHeight: 44 } },
}));

export const Lead = styled('p')(({ theme }) => ({
  ...theme.typography.bodySm,
  flex: 1,
  margin: 0,
  color: theme.maker.text.secondary,
  [theme.breakpoints.down('sm')]: { flex: '1 1 100%' },
}));

/** The word, then a short bar. A phone has the bar first, so the words end on one line. */
export const Progress = styled('span')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: '88px 112px',
  alignItems: 'center',
  gap: theme.maker.space.md,
  '& > [aria-hidden]': { height: 4 },
  // A tablet and a small laptop have no room for it, and the word says the same.
  [theme.breakpoints.between('sm', 'lg')]: {
    gridTemplateColumns: '88px',
    '& > [aria-hidden]': { display: 'none' },
  },
  [theme.breakpoints.down('sm')]: {
    display: 'flex',
    flexDirection: 'row-reverse',
    gap: 12,
    '& > [aria-hidden]': { width: 40 },
  },
}));

/** Teal for what is well, brown for what needs a look. The word says it too. */
export const Word = styled('span')(({ theme }) => ({
  ...theme.typography.bodySm,
  color: theme.maker.text.secondary,
  fontVariantNumeric: 'tabular-nums',
  whiteSpace: 'nowrap',
  '&[data-tone="good"]': {
    color: theme.maker.scale.teal['700'],
    fontWeight: theme.typography.fontWeightMedium,
  },
  '&[data-tone="bad"]': { color: WARNING.words, fontWeight: 600 },
  '& > svg': { display: 'none' },
  // The company's accent may itself be yellow, red or green.
  '[data-company-look] &[data-signal]': {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 4,
    '& > svg': { display: 'block', flexShrink: 0 },
    '&[data-signal="done"]': { color: '#17643E' },
    '&[data-signal="overdue"]': { color: '#8B500C' },
    '&[data-signal="failed"]': { color: '#AB2939' },
  },
}));

/** Under a name: when this person's access ends or ended. */
export const End = styled('span')(({ theme }) => ({
  ...theme.typography.bodySm,
  display: 'block',
  color: theme.maker.text.secondary,
}));
