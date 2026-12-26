'use client';

import { styled } from '@mui/material/styles';
import { COARSE, glass, ring, TARGET, TOUCH, WIDE } from './write-styles';

/** Where the toolbar has no room for all of its tools beside each other. */
const NARROW = '@media (max-width: 799.95px)';

export const Toolbar = styled('div')(({ theme }) => ({
  ...glass(theme),
  position: 'relative',
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  minWidth: 0,
  padding: 5,
  overflowX: 'auto',
  scrollbarWidth: 'none',
  '&::-webkit-scrollbar': { display: 'none' },
  flexWrap: 'wrap',
  // As wide as its tools, over the middle of the page.
  [WIDE]: { justifySelf: 'center' },
}));

export const Tools = styled('div')(({ theme }) => ({
  display: 'flex',
  flex: 'none',
  gap: 2,
  '& + &': {
    paddingInlineStart: 8,
    marginInlineStart: 2,
    borderInlineStart: `1px solid ${theme.maker.border.default}`,
  },
  '&[data-extra="closed"]': { display: 'none' },
  '&[data-extra="open"]': {
    flex: '1 0 100%',
    flexWrap: 'wrap',
    alignItems: 'center',
    paddingTop: 5,
    borderTop: `1px solid ${theme.maker.border.default}`,
  },
  [NARROW]: {
    '&[data-rest="closed"]': { display: 'none' },
    // On a row of their own: as wide as the row, with a line between the groups only.
    '&[data-rest]': { flex: '1 1 auto' },
    '&[data-rest] > button': { flex: '1 1 32px', width: 'auto', minWidth: 32 },
  },
}));

/** Opens the rest of the tools, where they have no room. */
export const More = styled('div')({
  marginInlineStart: 'auto',
  // Beside the everyday tools, and what it opens under them.
  [NARROW]: { order: -1, marginInlineStart: 0 },
});

export const Tool = styled('button')(({ theme }) => ({
  display: 'grid',
  placeItems: 'center',
  width: TARGET,
  height: TARGET,
  padding: 0,
  border: 0,
  borderRadius: 8,
  background: 'transparent',
  color: theme.maker.text.primary,
  cursor: 'pointer',
  '&:hover:enabled:not([aria-pressed="true"], [aria-expanded])': {
    background: theme.maker.surface.overlay,
  },
  '&[aria-pressed="true"], &[aria-expanded]': {
    background: theme.maker.scale.gold['100'],
    color: theme.maker.scale.teal['700'],
  },
  '&:disabled': { color: theme.maker.text.disabled, cursor: 'default' },
  ...ring(theme),
  [COARSE]: { width: TOUCH, height: TOUCH },
}));

export const Style = styled('select')(({ theme }) => ({
  ...theme.typography.label,
  flex: 'none',
  height: TARGET,
  paddingInline: 8,
  border: 0,
  borderRadius: 8,
  background: 'transparent',
  color: theme.maker.text.primary,
  cursor: 'pointer',
  '&:hover': { background: theme.maker.surface.overlay },
  ...ring(theme),
  [COARSE]: { height: TOUCH, fontSize: 16 },
}));
