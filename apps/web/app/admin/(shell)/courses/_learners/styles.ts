'use client';

import { styled, type Theme } from '@mui/material/styles';
import { ROOMY_CONTENT } from '../../../_list/styles';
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

/** The parts of the row ask how wide it is. */
export const Bar = styled('div')({ container: 'page / inline-size', minWidth: 0 });

/** Whom the list shows, the file, and enrolling where the page has no picture to offer it on. */
export const Head = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  // All are as tall as the tallest, which is the file's button.
  alignItems: 'stretch',
  justifyContent: 'flex-end',
  gap: theme.maker.space.sm,
  [theme.breakpoints.down('sm')]: { '& > button': { flex: '1 1 100%', minHeight: 44 } },
}));

/** On a phone the filter and the file each have half of the row. */
const half = (theme: Theme) => ({
  [theme.breakpoints.down('sm')]: {
    flex: '1 1 0',
    minWidth: 0,
    '& > *': { flex: 1, maxWidth: 'none' },
    '& button': { flex: 1, minWidth: 0, minHeight: 44, paddingInline: 12 },
  },
});

export const Filter = styled('div')(({ theme }) => ({
  display: 'flex',
  marginInlineEnd: 'auto',
  ...half(theme),
}));

/** Wide enough for the words of both states, so nothing moves while a file is made. */
export const Export = styled('div')(({ theme }) => ({
  display: 'flex',
  '& button': { minWidth: 136 },
  ...half(theme),
}));

/** Who the list is of. Beside the filter where it fits whole, else under the row. */
export const Lead = styled('p')(({ theme }) => ({
  ...theme.typography.bodySm,
  order: 1,
  flex: '1 1 100%',
  alignSelf: 'center',
  margin: 0,
  color: theme.maker.text.secondary,
  [ROOMY_CONTENT]: { order: 0, flex: '1 1 0' },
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
