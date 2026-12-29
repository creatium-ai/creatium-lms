'use client';

import { styled, type Theme } from '@mui/material/styles';

// The shell's own line for a phone, so that the bar never lies over the sidebar of a tablet.
const onPhone = (theme: Theme): string => theme.breakpoints.down('md');

/** The search row and the bar share one place from a tablet up, so that a tick moves nothing. */
export const Head = styled('div')(({ theme }) => ({
  display: 'grid',
  minWidth: 0,
  '& > *': { gridArea: '1 / 1', minWidth: 0 },
  [theme.breakpoints.up('md')]: {
    '&:has(> [data-choice-bar]) > [role="search"]': { visibility: 'hidden' },
  },
}));

export const Bar = styled('section')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: theme.maker.space.sm,
  padding: `0 ${theme.maker.space.md}px`,
  borderRadius: theme.maker.corner.controlMd,
  background: theme.maker.surface.inset,
  [onPhone(theme)]: {
    position: 'fixed',
    zIndex: theme.zIndex.appBar,
    insetInline: 0,
    bottom: 0,
    flexWrap: 'wrap',
    gap: theme.maker.space.xs,
    padding: theme.maker.space.xs,
    paddingBottom: `max(${theme.maker.space.xs}px, env(safe-area-inset-bottom))`,
    borderRadius: `${theme.maker.corner.controlMd}px ${theme.maker.corner.controlMd}px 0 0`,
    background: theme.maker.surface.page,
    boxShadow: `0 -1px 0 ${theme.maker.border.default}`,
    // The shell's row of tabs stands at the foot of a phone: the bar goes above it.
    'body:has([data-phone-tabs]) &': {
      insetInline: 16,
      bottom: 'calc(max(14px, env(safe-area-inset-bottom)) + 70px)',
      paddingBottom: theme.maker.space.xs,
      borderRadius: theme.maker.corner.controlMd,
      border: `1px solid ${theme.maker.border.default}`,
    },
  },
}));

export const Count = styled('p')(({ theme }) => ({
  ...theme.typography.label,
  flex: '1 1 0',
  minWidth: 0,
  margin: 0,
  [onPhone(theme)]: { paddingInline: theme.maker.space.xs },
}));

export const Actions = styled('div')(({ theme }) => ({
  display: 'flex',
  gap: theme.maker.space.xs,
  whiteSpace: 'nowrap',
  [onPhone(theme)]: {
    order: 1,
    width: '100%',
    // Both buttons keep to one line down to 320 px.
    '& > button': { flex: '1 1 auto', minHeight: 44, paddingInline: theme.maker.space.xs },
  },
}));

/** Under the list, as tall as the bar of a phone, so that the last row can be scrolled clear. */
export const Room = styled('div')(({ theme }) => ({
  display: 'none',
  [onPhone(theme)]: { display: 'block' },
}));

/** A ticked row of the phone list has the tint of a ticked row of the table. */
export const Ticked = styled('div')(({ theme }) => ({
  '& li[data-selected]': { background: theme.maker.surface.inset },
}));
