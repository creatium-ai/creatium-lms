'use client';

import { styled } from '@mui/material/styles';

const PHONE = 'sm';
const NAME_MIN_WIDTH = 180;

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
  // Only a name breaks: half a date or a verdict on a second line is hard to read down a column.
  '& td:not(:first-of-type)': { whiteSpace: 'nowrap' },
  // Room for a score beside the rest on a laptop, with the row's menu still in view.
  '& th, & td': { paddingInline: theme.maker.space.sm },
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
