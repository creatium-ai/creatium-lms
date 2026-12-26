'use client';

import { styled } from '@mui/material/styles';
import { Button, MEDIA_CARD_CELL, SHORT_SCREEN, ToggleGroup } from '@open-lms/maker-ui';
import { ShellLink } from '../../../_ui/parts';

/** The categories on the left and the search on the right, as in Maker's course library. */
export const Toolbar = styled('div')({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: '20px 32px',
  minWidth: 0,
});

export const Find = styled('div')({
  display: 'flex',
  flex: '1 1 400px',
  justifyContent: 'flex-end',
  gap: 12,
  // Beside the many filters of the library it can do with less.
  '&[data-short]': { flexBasis: 320 },
  // A type to filter by takes the room of one more menu.
  '&[data-full]': { flexBasis: 620 },
  minWidth: 0,
  marginLeft: 'auto',
  '& > :not(button)': { flex: '0 1 260px', minWidth: 0 },
  '&[data-alone]': { flexBasis: 240, maxWidth: 260 },
  '@media (max-width: 759.95px)': {
    '&, &[data-alone], &[data-short], &[data-full]': { flexBasis: '100%', maxWidth: 'none' },
    flexWrap: 'wrap',
    '& > :not(button)': { flex: '1 1 100%' },
  },
});

export const Status = styled('div')({
  '&&': { flex: '0 0 140px' },
  '& button': { borderRadius: 10 },
  '@media (max-width: 759.95px)': {
    // Narrow enough for two of them beside each other at 320.
    '&&': { order: 1, flex: '1 1 130px' },
  },
});

/** Cards or rows. It keeps its size: beside the search on a wide screen, at the end of the menus on a phone. */
export const Look = styled(ToggleGroup)({
  '&&': { flex: 'none', alignSelf: 'center' },
  '@media (max-width: 759.95px)': { '&&': { order: 1, marginLeft: 'auto' } },
});

/** Where the filters of the library have a line of their own, and just fit in it. */
const TABLET = '@media (min-width: 760px) and (max-width: 899.95px)';

/** Close together: all of them stand beside the search on a small desktop. */
export const Pills = styled(ToggleGroup)(({ theme }) => ({
  gap: 6,
  padding: 0,
  background: 'none',
  border: 0,
  borderRadius: 0,
  '& button': {
    minHeight: 32,
    padding: '0 10px',
    overflowWrap: 'anywhere',
    whiteSpace: 'normal',
    color: theme.maker.text.primary,
    background: theme.maker.surface.card,
    border: `1px solid ${theme.maker.border.default}`,
    borderRadius: 10,
    '@media (pointer: coarse)': { minHeight: 44, padding: '0 16px' },
    [TABLET]: { padding: '0 8px' },
  },
  [TABLET]: { gap: 4 },
  '& button[aria-pressed="true"]': { borderColor: theme.maker.surface.action },
}));

/** The first few categories, and the menu with the rest in the look of one of them. */
export const Categories = styled('div')({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: 8,
  minWidth: 0,
});

export const MoreCategories = styled('div')({
  minWidth: 96,
  maxWidth: 220,
  '& button': {
    minHeight: 32,
    borderRadius: 10,
    '@media (pointer: coarse)': { minHeight: 44 },
  },
});

export const ListStack = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: 40,
  minWidth: 0,
  [theme.breakpoints.down('md')]: { gap: 28 },
}));

export const Sections = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: 64,
  minWidth: 0,
  [theme.breakpoints.down('md')]: { gap: 44 },
}));

export const Section = styled('section')({ display: 'grid', gap: 20, minWidth: 0 });

/** It gives way to "See all", which stays beside it on a phone. */
export const SectionName = styled('div')({
  flex: '1 1 0',
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'baseline',
  gap: '2px 14px',
  minWidth: 0,
  overflowWrap: 'anywhere',
});

export const Count = styled('span')(({ theme }) => ({
  ...theme.typography.bodySm,
  color: theme.maker.text.secondary,
}));

/** The state of a course in its row, with who does not see it under that. */
export const State = styled('span')({
  display: 'grid',
  justifyItems: 'start',
  gap: 4,
  '& > :empty': { display: 'none' },
});

/** Cards beside each other on a wide screen: few enough to leave air around each. */
export const WIDE_COLUMNS = 3;
const PHONE = '@media (max-width: 559.95px)';
const WIDE = '@media (min-width: 880px)';
const SMALL_CARDS = '@media (min-width: 1080px)';

/** On a phone it can stand under the name, so its word starts where the name does. */
export const Rename = styled(Button)({ [PHONE]: { marginInlineStart: -12 } });

/** The courses. It takes focus after a page change, so it has no outline of its own. */
export const Grid = styled('ul')(({ theme }) => ({
  listStyle: 'none',
  margin: 0,
  padding: 0,
  display: 'grid',
  // Rows with a small picture on a phone, two cards across from a tablet.
  gridTemplateColumns: 'minmax(0, 1fr)',
  [PHONE]: { '& > li + li': { borderTop: `1px solid ${theme.maker.border.default}` } },
  '@media (min-width: 560px)': { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 24 },
  [WIDE]: {
    gridTemplateColumns: `repeat(${WIDE_COLUMNS}, minmax(0, 1fr))`,
    gap: 24,
    [`&[data-row] > li:nth-of-type(n + ${WIDE_COLUMNS + 1})`]: { display: 'none' },
  },
  [SMALL_CARDS]: {
    '&[data-small]': { gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 24 },
  },
  // A big screen has room for a fourth.
  '@media (min-width: 1900px)': {
    '&:not([data-row])': { gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' },
  },
  [SHORT_SCREEN]: { gap: 16 },
  '& > li': { ...MEDIA_CARD_CELL, minWidth: 0 },
  minWidth: 0,
  '&:focus': { outline: 'none' },
  '&[aria-busy="true"]': { opacity: 0.55 },
}));

/** The courses as rows. It takes focus after a page change, like the cards. */
export const TableBox = styled('div')({ minWidth: 0, '&:focus': { outline: 'none' } });

// Both are in the page and the width decides which is drawn, so a phone's first paint is right.
export const WideRows = styled('div')(({ theme }) => ({
  minWidth: 0,
  '& time': { whiteSpace: 'nowrap' },
  [theme.breakpoints.down('md')]: { display: 'none' },
}));

export const NarrowRows = styled('div')(({ theme }) => ({
  minWidth: 0,
  display: 'none',
  overflowWrap: 'anywhere',
  [theme.breakpoints.down('md')]: { display: 'block' },
}));

export const RowLink = styled(ShellLink)(({ theme }) => ({
  ...theme.typography.label,
  display: 'flex',
  alignItems: 'center',
  gap: theme.maker.space.sm,
  minHeight: 44,
  color: theme.maker.text.primary,
  textDecoration: 'none',
  overflowWrap: 'anywhere',
  '& > img': {
    flex: 'none',
    width: 64,
    height: 44,
    objectFit: 'cover',
    borderRadius: theme.maker.corner.default,
  },
  '&:hover': { textDecoration: 'underline', textUnderlineOffset: 3 },
  '&:focus-visible': { outline: `2px solid ${theme.maker.border.focused}`, outlineOffset: 2 },
}));
