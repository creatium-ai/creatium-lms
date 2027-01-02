'use client';

import { styled } from '@mui/material/styles';
import { ShellLink } from '../_ui/parts';

/** The field stays in sight while the results scroll under it. */
export const Field = styled('div')(({ theme }) => ({
  position: 'sticky',
  top: -theme.maker.space.xxs,
  zIndex: 1,
  paddingBlock: theme.maker.space.xxs,
  background: theme.palette.background.paper,
}));

/** As tall as a few results from the start, so the window does not jump as they come. */
export const Found = styled('div')(({ theme }) => ({
  display: 'grid',
  alignContent: 'start',
  gap: theme.maker.space.md,
  minHeight: 280,
}));

export const List = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.md,
  minWidth: 0,
  '& [role="group"]': { display: 'grid', minWidth: 0 },
}));

export const GroupName = styled('span')(({ theme }) => ({
  ...theme.typography.bodySm,
  paddingInline: theme.maker.space.xs,
  paddingBottom: theme.maker.space.xxs,
  color: theme.maker.text.secondary,
}));

export const Option = styled(ShellLink)(({ theme }) => ({
  ...theme.typography.body,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: theme.maker.space.sm,
  minWidth: 0,
  minHeight: 44,
  // Clear of the field that stays above the list.
  scrollMarginTop: 72,
  paddingInline: theme.maker.space.xs,
  borderRadius: theme.maker.corner.controlSm,
  color: theme.maker.text.primary,
  textDecoration: 'none',
  '& > *': { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  '& small': {
    ...theme.typography.bodySm,
    flex: '0 1 auto',
    maxWidth: '50%',
    color: theme.maker.text.secondary,
  },
  '&:hover, &[aria-selected="true"]': { background: theme.maker.scale.teal['50'] },
}));

export const Nothing = styled('p')(({ theme }) => ({
  ...theme.typography.body,
  margin: 0,
  paddingInline: theme.maker.space.xs,
  color: theme.maker.text.secondary,
  overflowWrap: 'anywhere',
}));

const TILE = 36;

/** On the menu of a low window there is room for its places only. The account menu has the search there. */
export const LOW_WINDOW = '@media (max-height: 669.95px)';

export const Tile = styled('button')(({ theme }) => ({
  position: 'relative',
  display: 'grid',
  placeItems: 'center',
  flex: 'none',
  width: TILE,
  height: TILE,
  padding: 0,
  border: 0,
  borderRadius: theme.maker.corner.controlSm,
  background: theme.maker.rail.tile,
  // The menu is dark and the bar of a phone is light: both set the color of what is on them.
  color: 'inherit',
  cursor: 'pointer',
  '&:hover': { background: theme.maker.rail.tileHover },
  '&:focus-visible': { outline: '2px solid currentColor', outlineOffset: 2 },
  '&[data-place="rail"]': { [LOW_WINDOW]: { display: 'none' } },
  '&[data-place="phone"]': { width: 44, height: 44, '&:focus-visible': { outlineOffset: -4 } },
}));
