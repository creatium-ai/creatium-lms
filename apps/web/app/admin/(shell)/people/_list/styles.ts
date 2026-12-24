'use client';

import { styled } from '@mui/material/styles';

export * from '../../../_list/styles';
export * from './row-styles';

// Room for every role, the status and a search that is still of use on one line.
const ONE_LINE = '@container page (min-width: 860px)';

/**
 * One row: the roles, then the status and a small search at its end. Where that does not fit the
 * search comes first with the status beside it, and the roles have the next line.
 */
export const Toolbar = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr) auto',
  gridTemplateAreas: '"search status" "roles roles"',
  alignItems: 'start',
  gap: theme.maker.space.sm,
  minWidth: 0,
  '& > :nth-of-type(2)': { gridArea: 'status', minWidth: 132 },
  '& > :nth-of-type(3)': { gridArea: 'search' },
  [ONE_LINE]: {
    gridTemplateColumns: 'minmax(0, 1fr) auto 240px',
    gridTemplateAreas: '"roles status search"',
    alignItems: 'center',
    gap: theme.maker.space.xs,
  },
}));

/** The roles stay on one line; a phone moves them sideways, up to the edge of its screen. */
export const RoleChoices = styled('div')({
  gridArea: 'roles',
  minWidth: 0,
  overflowX: 'auto',
  scrollbarWidth: 'none',
  // Room for the line around the choice that has focus, which a scrolling box would cut.
  padding: 4,
  margin: -4,
  '&& > *': { flexWrap: 'nowrap', maxWidth: 'none' },
});
