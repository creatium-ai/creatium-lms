'use client';

import { styled, type CSSObject, type Theme } from '@mui/material/styles';
import { SHORT_SCREEN, WINDOW_TOP } from '@open-lms/maker-ui';
import { companyGround, paperGround } from '../../../_look/ground';

const ON_PHONE = '[data-layout="phone"] &';

const underWindowTop = (px: number): string => `calc(${WINDOW_TOP} + ${px}px)`;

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
    scrollPaddingTop: underWindowTop(top + theme.maker.controlHeight.md * 2 + theme.maker.space.sm),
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
  top: underWindowTop(topsOf(theme).wide),
  zIndex: theme.zIndex.appBar - 2,
  [ON_PHONE]: {
    top: underWindowTop(topsOf(theme).phone),
    [SHORT_SCREEN]: { top: underWindowTop(topsOf(theme).short) },
  },
  display: 'grid',
  gridTemplateColumns: '1fr auto auto',
  alignItems: 'center',
  '&::before': {
    content: '""',
    position: 'absolute',
    inset: 0,
    zIndex: -1,
    background: paperGround(theme.maker.surface.page, 'var(--maker-ground-image)'),
    backgroundAttachment: 'fixed',
    '[data-company-look] &': companyGround,
  },
  marginBottom: 26,
  marginTop: -2,
  '&&& h1[data-page-title]': {
    color: theme.maker.rail.bg,
    lineHeight: 1.2,
    fontWeight: 500,
    letterSpacing: '-.04em',
    fontSize: 38,
  },
  '@media (max-width: 700px)': {
    gridTemplateColumns: '1fr auto',
    marginBottom: 20,
    marginTop: 2,
    paddingBottom: 24,
    '&&& h1[data-page-title]': { fontSize: 30 },
  },
}));

export const Waiting = styled('span')(({ theme }) => ({
  ...theme.typography.bodySm,
  color: theme.maker.text.secondary,
  whiteSpace: 'nowrap',
  marginRight: theme.maker.space.sm,
  '@media (max-width: 700px)': {
    position: 'absolute',
    left: 0,
    bottom: 0,
    fontSize: 14,
    marginRight: 0,
    lineHeight: '21px',
  },
}));

export const Actions = styled('div')(({ theme }) => ({
  display: 'flex',
  gap: theme.maker.corner.controlMd,
  // Also while no button is in it, so nothing moves when they come.
  minHeight: theme.maker.controlHeight.input,
  '@media (max-width: 700px)': { gridArea: '1 / 2' },
  '@media (max-width: 359.95px)': {
    gap: 0,
    '& > button': { paddingInline: theme.maker.space.xs },
  },
}));

export const Said = styled('div')(({ theme }) => ({
  outline: 0,
  '&:not(:empty)': { marginBottom: theme.maker.space.lg },
}));
