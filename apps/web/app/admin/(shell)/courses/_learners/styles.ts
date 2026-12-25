'use client';

import { styled } from '@mui/material/styles';

const PHONE = 'sm';
const NAME_MIN_WIDTH = 180;
const NAME_MIN_CROWDED = 150;
/** What every column needs beside a score and a due date. */
const ALL_WITH_ROOM = 1050;
/** Up to this wide, as on a tablet, the last columns fold under what they belong to. */
const FOLDS = '@container (max-width: 760px)';
const NAME_MIN_FOLDED = 108;
export const TABLE_MIN_WIDTH = 480;

/** The learners. It takes focus after a page change, so it has no outline of its own. */
export const Stack = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.md,
  minWidth: 0,
  '&:focus': { outline: 'none' },
  // Nobody yet: said in less room on a phone.
  [theme.breakpoints.down(PHONE)]: { '& > div:only-child': { paddingBlock: 12 } },
}));

// Both are in the page and the width decides which is drawn, so a phone's first paint is right.
export const WideOnly = styled('div')(({ theme }) => ({
  minWidth: 0,
  // Room for a usual email, which has no space to break at. The table scrolls sideways when narrow.
  '& td:first-of-type > span': { minWidth: NAME_MIN_WIDTH },
  // Only a name breaks: half a date on a second line is hard to read down a column.
  '& td:not(:first-of-type)': { whiteSpace: 'nowrap' },
  // Room for a score beside the rest on a laptop, with the row's menu still in view.
  '& th, & td': { paddingInline: theme.maker.space.sm },
  [`@container (max-width: ${ALL_WITH_ROOM}px)`]: {
    '&[data-crowded] td:first-of-type > span': { minWidth: NAME_MIN_CROWDED },
  },
  [FOLDS]: {
    '& [data-column="enrolled"], & [data-column="watched"]': { display: 'none' },
    '& th, & td': { paddingInline: theme.maker.space.xs },
    '&& td:first-of-type > span': { minWidth: NAME_MIN_FOLDED },
  },
  [theme.breakpoints.down(PHONE)]: { display: 'none' },
}));

export const NarrowOnly = styled('div')(({ theme }) => ({
  minWidth: 0,
  display: 'none',
  overflowWrap: 'anywhere',
  [theme.breakpoints.down(PHONE)]: { display: 'block' },
}));

export const Name = styled('span')(({ theme }) => ({
  ...theme.typography.label,
  display: 'inline-flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: theme.maker.space.xs,
  overflowWrap: 'anywhere',
}));

/** Said under a fact while the table has no column for it. */
export const Fold = styled('span')(({ theme }) => ({
  ...theme.typography.caption,
  display: 'none',
  color: theme.maker.text.secondary,
  '&[data-late]': { color: theme.maker.status.error.fg },
  [FOLDS]: { display: 'block' },
}));

/** Beside a fact while the table has room for it. */
export const Wide = styled('span')({ display: 'inline-flex', [FOLDS]: { display: 'none' } });
