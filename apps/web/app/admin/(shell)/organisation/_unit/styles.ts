'use client';

import { styled } from '@mui/material/styles';
import { MIN_TOUCH_TARGET } from '../../../_ui/touch';
import { whenNarrow } from '../_tree/styles';

export const Row = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: theme.maker.space.xs,
  minWidth: 0,
}));

/** The unit's name beside what can be changed, and a line about it under both. */
export const UnitTop = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: `${theme.maker.space.xs}px ${theme.maker.space.lg}px`,
  minWidth: 0,
  overflowWrap: 'anywhere',
  '& > p': {
    ...theme.typography.body,
    flexBasis: '100%',
    order: 1,
    margin: 0,
    color: theme.maker.text.secondary,
  },
  ...whenNarrow({ '& > :last-child': { order: 2 } }),
}));

/** The way back, its words in line with the page's left edge. */
export const Back = styled('div')(({ theme }) => ({ marginInlineStart: -theme.maker.space.sm }));

/** The people, and beside them who manages the unit when that may be seen. */
export const UnitParts = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr)',
  alignItems: 'start',
  gap: `var(--maker-page-gap, ${theme.maker.space.lg}px) ${theme.maker.space.lg}px`,
  minWidth: 0,
  '@container org (min-width: 860px)': {
    '&[data-managers="true"]': { gridTemplateColumns: 'minmax(0, 1.9fr) minmax(0, 1fr)' },
  },
}));

/** Finding someone in the unit, and adding someone to it. */
export const PeopleTop = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(min(240px, 100%), 1fr))',
  alignItems: 'start',
  gap: theme.maker.space.sm,
  minWidth: 0,
}));

/** The unit's change buttons, at the full touch size where a thumb is the pointer. */
export const Actions = styled(Row)(whenNarrow({ '& > button': { minHeight: MIN_TOUCH_TARGET } }));

// It takes the focus when the row that held it is removed; it is not a control, so it draws no ring.
export const People = styled('ul')({
  listStyle: 'none',
  margin: 0,
  padding: 0,
  minWidth: 0,
  '&:focus': { outline: 'none' },
});

/** What ends a row. It sits over the row's link, so it is its own target. */
export const RowEnd = styled('span')({ position: 'relative', marginInlineStart: 'auto' });

// The name's link fills the nearest positioned box, so the row is one: all of it opens the person.
export const PersonItem = styled('li')(({ theme }) => ({
  position: 'relative',
  display: 'grid',
  gridTemplateColumns: 'auto minmax(0, 1fr)',
  alignItems: 'center',
  gap: theme.maker.space.sm,
  minHeight: 64,
  paddingBlock: theme.maker.space.xs,
  boxSizing: 'border-box',
  overflowWrap: 'anywhere',
  '& + &': { borderTop: `1px solid ${theme.maker.border.default}` },
}));

export const PersonText = styled('div')({ display: 'grid', gap: 2, minWidth: 0 });

export const PersonName = styled('span')(({ theme }) => ({
  ...theme.typography.label,
  color: theme.maker.text.primary,
}));

/** Takes the focus when a unit opens; it is not a control, so it draws no ring. */
export const CardTop = styled('div')(({ theme }) => ({
  minWidth: 0,
  // Focus scrolls it to the top of the window, where the phone's bar would cover the way back.
  scrollMarginTop: theme.maker.additive.shell.phoneBarHeight + theme.maker.space.sm,
  '&:focus': { outline: 'none' },
}));

export const LoadingBox = styled('div')(({ theme }) => ({
  display: 'flex',
  justifyContent: 'center',
  padding: theme.maker.space.xl,
}));
