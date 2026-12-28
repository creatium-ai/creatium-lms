'use client';

import { styled, type CSSObject, type Theme } from '@mui/material/styles';
import { SHORT_SCREEN, WINDOW_TOP } from '@open-lms/maker-ui';
import { companyGround, companyPhoto, paperGround } from '../../../_look/ground';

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
    '[data-company-photo] &': companyPhoto,
  },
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
    gridTemplateColumns: '1fr auto',
    gridTemplateRows: 'auto 18px',
    marginBottom: theme.maker.space.lg,
    '& > :first-child': { gridArea: '1 / 1' },
    '& p': { display: 'none' },
  },
}));

export const Waiting = styled('span')(({ theme }) => ({
  ...theme.typography.bodySm,
  color: theme.maker.text.secondary,
  whiteSpace: 'nowrap',
  marginRight: theme.maker.space.sm,
  '@media (max-width: 700px)': {
    gridArea: '2 / 1',
    marginRight: 0,
    lineHeight: '18px',
  },
}));

export const Actions = styled('div')(({ theme }) => ({
  display: 'flex',
  gap: theme.maker.space.xs,
  '@media (max-width: 700px)': { gridArea: '1 / 2 / 3' },
  '@media (max-width: 359.95px)': {
    gap: 0,
    '& > button': { paddingInline: theme.maker.space.xs },
  },
}));

export const Said = styled('div')(({ theme }) => ({
  outline: 0,
  '&:not(:empty)': { marginBottom: theme.maker.space.lg },
}));
