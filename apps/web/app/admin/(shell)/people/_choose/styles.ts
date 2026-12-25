'use client';

import { styled, type Theme } from '@mui/material/styles';

// The shell's own line for a phone, so that the bar never lies over the sidebar of a tablet.
const onPhone = (theme: Theme): string => theme.breakpoints.down('md');

export const Bar = styled('section')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: theme.maker.space.sm,
  padding: `${theme.maker.space.xs}px ${theme.maker.space.md}px`,
  borderRadius: theme.maker.corner.controlMd,
  background: theme.maker.surface.tertiaryHover,
  [onPhone(theme)]: {
    position: 'fixed',
    zIndex: theme.zIndex.appBar,
    insetInline: 0,
    bottom: 0,
    padding: theme.maker.space.md,
    paddingBottom: `max(${theme.maker.space.md}px, env(safe-area-inset-bottom))`,
    borderRadius: `${theme.maker.corner.controlMd}px ${theme.maker.corner.controlMd}px 0 0`,
    background: theme.maker.surface.page,
    boxShadow: `0 -1px 0 ${theme.maker.border.default}`,
    // The shell's row of tabs stands at the foot of a phone: the bar goes above it.
    'body:has([data-phone-tabs]) &': {
      insetInline: 16,
      bottom: 'calc(max(14px, env(safe-area-inset-bottom)) + 70px)',
      paddingBottom: theme.maker.space.md,
      borderRadius: theme.maker.corner.controlMd,
      border: `1px solid ${theme.maker.border.default}`,
    },
  },
}));

export const Count = styled('p')(({ theme }) => ({
  ...theme.typography.label,
  flex: '1 1 auto',
  margin: 0,
}));

export const Actions = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  gap: theme.maker.space.xs,
  [onPhone(theme)]: { order: 1, width: '100%', '& > button': { flex: '1 1 0', minHeight: 44 } },
}));

/** As tall as the bar, under the list, so that the last row is never behind it. */
export const Room = styled('div')(({ theme }) => ({
  display: 'none',
  [onPhone(theme)]: { display: 'block', height: 132 },
}));
