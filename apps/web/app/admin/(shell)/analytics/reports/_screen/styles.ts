'use client';

import { styled } from '@mui/material/styles';
import { MIN_TOUCH_TARGET } from '../../../../_ui/touch';

export { Group, GroupName, ListCard, Soft } from '../../../settings/people-fields/_screen/styles';
export { Buttons, PolicyLink as ReportLink } from '../../../settings/policies/_screen/styles';

/** The choice of columns: two beside each other where there is room. */
export const Columns = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
  gap: theme.maker.space.xxs,
  [theme.breakpoints.down('sm')]: {
    gridTemplateColumns: 'minmax(0, 1fr)',
    gridAutoRows: MIN_TOUCH_TARGET,
  },
}));

/** One column of a report, under the first one on a phone. */
export const Line = styled('span')({ display: 'block' });

/** One choice, no wider than its words need. */
export const Narrow = styled('div')({ width: '100%', maxWidth: 320 });

/** What to know about the choice over it, with the way to change that. */
export const Fewer = styled('div')(({ theme }) => ({
  display: 'grid',
  justifyItems: 'start',
  gap: theme.maker.space.xs,
  marginTop: theme.maker.space.sm,
}));

export const Wrong = styled('p')(({ theme }) => ({
  ...theme.typography.bodySm,
  margin: 0,
  color: theme.maker.status.error.fg,
}));
