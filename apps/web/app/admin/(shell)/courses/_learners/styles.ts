'use client';

import { styled, type Theme } from '@mui/material/styles';
import { DESKTOP_CONTENT } from '../../../_list/styles';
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
  gap: theme.maker.space.sm,
  // Enrolling stands at the end where there is no list to filter.
  '& > button': { marginInlineStart: 'auto' },
  [theme.breakpoints.down('sm')]: { '& > button': { flex: '1 1 100%', minHeight: 44 } },
}));

/** The file, and enrolling after it. Where the row is full both go to the next one, never one alone. */
export const Ends = styled('div')(({ theme }) => ({
  display: 'flex',
  gap: theme.maker.space.sm,
  [theme.breakpoints.down('sm')]: {
    display: 'contents',
    '& > button': { flex: '1 1 100%', minHeight: 44 },
  },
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

/** As wide as most names, and a row of its own on a phone. The line beside it has all of a longer one. */
export const Among = styled('div')(({ theme }) => ({
  flex: '0 1 220px',
  minWidth: 0,
  [theme.breakpoints.down('sm')]: { flex: '1 1 100%', '& button': { minHeight: 44 } },
}));

/** Wide enough for the words of both states, so nothing moves while a file is made. */
export const Export = styled('div')(({ theme }) => ({
  display: 'flex',
  '& button': { minWidth: 136 },
  ...half(theme),
}));

/** Who the list is of. Beside the filters where it fits whole, else under the row, as a team's name is. */
export const Lead = styled('p')(({ theme }) => ({
  ...theme.typography.bodySm,
  order: 1,
  flex: '1 1 100%',
  alignSelf: 'center',
  margin: 0,
  color: theme.maker.text.secondary,
  overflowWrap: 'anywhere',
  [DESKTOP_CONTENT]: { '&:not([data-names])': { order: 0, flex: '1 1 max-content' } },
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
    rowGap: 0,
    '& > [aria-hidden]': { display: 'none' },
  },
  [theme.breakpoints.down('sm')]: {
    display: 'flex',
    flexDirection: 'row-reverse',
    gap: 12,
    '& > [aria-hidden]': { width: 40 },
    '&[data-also]': { flexDirection: 'row', gap: 8 },
  },
}));

/** What else there is to say of them, quiet beside the word. */
export const Also = styled('span')(({ theme }) => ({
  ...theme.typography.bodySm,
  color: theme.maker.text.secondary,
  whiteSpace: 'nowrap',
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
