'use client';

import { styled } from '@mui/material/styles';
import { VisuallyHidden } from '../../../_ui/parts';
import { Quiet, whenNarrow } from '../_tree/styles';

/** A tablet held upright: the columns stand beside the name, with little room left for it. */
const TIGHT = '@container org (min-width: 560px) and (max-width: 759.95px)';

/** Who a person is, and how they are doing beside that or, on a phone, under it. */
export const PersonFacts = styled('div')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: theme.maker.space.md,
  minWidth: 0,
  ...whenNarrow({ flexDirection: 'column', alignItems: 'stretch', gap: 2 }),
}));

/** Whole wherever it fits. Beside tight columns a longer one is cut at its end, never broken. */
export const Email = styled(Quiet)({
  [TIGHT]: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
});

/** The columns are as wide in every row, so bars, counts and days stand under each other. */
export const Learning = styled('div')(({ theme }) => ({
  ...theme.typography.caption,
  flexShrink: 0,
  display: 'grid',
  gridTemplateColumns: '80px 64px 88px',
  alignItems: 'center',
  columnGap: theme.maker.space.sm,
  color: theme.maker.text.secondary,
  [TIGHT]: { gridTemplateColumns: '48px 56px 88px', columnGap: theme.maker.space.xs },
  // One line with the bar under it, across the row.
  ...whenNarrow({
    display: 'flex',
    flexWrap: 'wrap',
    gap: `${theme.maker.space.xxs}px 4px`,
    '& > [aria-hidden]': { order: 1, flexBasis: '100%' },
  }),
}));

export const NoCourses = styled('span')({ gridColumn: '1 / 3' });

/** Words the columns do without for the eye. A phone shows them, and a screen reader reads them. */
export const Words = styled(VisuallyHidden)(
  whenNarrow({
    position: 'static',
    width: 'auto',
    height: 'auto',
    margin: 0,
    overflow: 'visible',
    clipPath: 'none',
  }),
);

export const Day = styled('span')({
  position: 'relative',
  gridColumn: 3,
  '& > :last-child': {
    display: 'inline-block',
    '&::first-letter': { textTransform: 'uppercase' },
  },
  ...whenNarrow({ '& > :last-child::first-letter': { textTransform: 'none' } }),
});
