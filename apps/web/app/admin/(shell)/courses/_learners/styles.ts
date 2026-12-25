'use client';

import { styled } from '@mui/material/styles';

const PHONE = 'sm';
const NAME_MIN_WIDTH = 180;
const NAME_MIN_CROWDED = 150;
/** What every column needs to stand on one line. */
const ALL_ON_ONE_LINE = 1050;

/** The learners. It takes focus after a page change, so it has no outline of its own. */
export const Stack = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.md,
  minWidth: 0,
  '&:focus': { outline: 'none' },
  // Nobody yet: said in less room on a phone.
  [theme.breakpoints.down(PHONE)]: { '& > div:only-child': { paddingBlock: 12 } },
}));

/** What came of a change, over the list. It takes no room until there is something to say. */
export const Outcome = styled('div')(({ theme }) => ({
  '& > :not(:empty)': { marginBottom: theme.maker.space.md },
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
  // Every column is there, in a card without room for them. The dates break (the fourth column, and
  // from the sixth on), so the menu stays in view.
  [`@container (max-width: ${ALL_ON_ONE_LINE}px)`]: {
    '&[data-crowded] td:nth-of-type(4), &[data-crowded] td:nth-of-type(n + 6)': {
      whiteSpace: 'normal',
    },
    '&[data-crowded] td:first-of-type > span': { minWidth: NAME_MIN_CROWDED },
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
