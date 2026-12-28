'use client';

import { styled, type CSSObject, type Theme } from '@mui/material/styles';
import { SHORT_SCREEN } from '@open-lms/maker-ui';

const ON_PHONE = '[data-layout="phone"] &';

/** How far from the top the bar stands while the page scrolls. */
const topsOf = (theme: Theme) => ({
  wide: theme.maker.space.sm,
  // Under a phone's own bar, which scrolls away when the phone is held sideways.
  phone: theme.maker.additive.shell.phoneBarHeight + theme.maker.space.xs,
  short: theme.maker.space.xs,
});

/**
 * What a browser keeps free at the top, so a focused control is never under the bar. The frame has a
 * rule of its own for a phone's bar (`clearOfTopBar`). The attribute makes this one stronger.
 */
function scrollRoom(theme: Theme): CSSObject {
  const { wide, phone, short } = topsOf(theme);
  const room = (top: number) => ({
    scrollPaddingTop: top + theme.maker.controlHeight.md * 2 + theme.maker.space.sm,
  });
  return {
    'html:has(&)': room(wide),
    'html:has([data-layout="phone"] &[data-live-state])': {
      ...room(phone),
      [SHORT_SCREEN]: room(short),
    },
  };
}

export const Place = styled('header')(({ theme }) => ({
  ...scrollRoom(theme),
  position: 'sticky',
  top: topsOf(theme).wide,
  zIndex: theme.zIndex.appBar - 2,
  [ON_PHONE]: { top: topsOf(theme).phone, [SHORT_SCREEN]: { top: topsOf(theme).short } },
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  background: theme.maker.surface.page,
  marginBottom: theme.maker.controlHeight.md,
  '& h1': {
    color: theme.maker.rail.bg,
    lineHeight: 1.2,
    '@media (min-width: 701px)': {
      fontSize: theme.maker.controlHeight.md - theme.maker.focusRing.width,
    },
  },
  '& p': { marginTop: 0, lineHeight: 1.5, fontWeight: 400 },
  '@media (max-width: 700px)': {
    marginBottom: theme.maker.space.lg,
    '& p': { display: 'none' },
  },
}));

export const Actions = styled('div')(({ theme }) => ({
  display: 'flex',
  gap: theme.maker.space.xs,
  '@media (max-width: 359.95px)': {
    gap: 0,
    '& > button': { paddingInline: theme.maker.space.xs },
  },
}));

export const Said = styled('div')(({ theme }) => ({
  outline: 0,
  '&:not(:empty)': { marginBottom: theme.maker.space.lg },
}));
