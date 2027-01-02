'use client';

import { styled, type CSSObject, type Theme } from '@mui/material/styles';
import { Dialog, SHORT_SCREEN, WINDOW_HEIGHT } from '@open-lms/maker-ui';

const part = (name: string): string => `& [data-overlay="${name}"]`;

/** The way back is before the title. In the page it comes after it, as all of a dialog's tools do. */
const head = (theme: Theme): CSSObject => ({
  [part('head')]: { alignItems: 'center', gap: theme.maker.space.sm },
  [part('tools')]: { order: -1, '&:empty': { display: 'none' } },
  [part('title')]: { ...theme.typography.sectionTitle, color: theme.maker.surface.action },
});

const sections = (theme: Theme): CSSObject => ({
  '&[data-dividers] > *': { paddingInline: 28 },
  '&[data-dividers] > :first-child': { padding: '20px 28px 10px', borderBottom: 0 },
  '&[data-dividers] > :nth-child(2)': { paddingBlock: '8px 20px' },
  '&[data-dividers] > :nth-child(3)': {
    padding: '12px 24px 12px 28px',
    borderColor: theme.maker.border.default,
    background: theme.maker.surface.actionSecondary,
    borderRadius: 'inherit',
    borderTopLeftRadius: 0,
    borderTopRightRadius: 0,
  },
});

/** Full height on phones with room for the bottom safe area. */
const phone: CSSObject = {
  alignSelf: 'end',
  height: WINDOW_HEIGHT,
  maxHeight: WINDOW_HEIGHT,
  borderRadius: 0,
  [part('title')]: { fontSize: '1.3125rem' },
  '&[data-dividers] > *': { paddingInline: 16 },
  '&[data-dividers] > :first-child': { padding: '16px 12px 8px 16px' },
  '&[data-dividers] > :nth-child(2)': { paddingBlock: '4px 16px' },
  '&[data-dividers] > :nth-child(3)': {
    padding: '12px 16px max(12px, env(safe-area-inset-bottom, 0px))',
    borderRadius: 0,
  },
};

/** A long address in one of its parts is cut there. Without this it makes the panel wider than the page. */
const narrow: CSSObject = { minWidth: 0, '& > *': { minWidth: 0 } };

const side = (name: 'left' | 'right'): string => `max(20px, env(safe-area-inset-${name}, 0px))`;

/** The steps with a height of their own, which a phone on its side has no room for. */
const PASTE = '&:has([data-paste])';
const LIBRARY = '&:has([data-library]:not([hidden]))';

/** A phone on its side: the way back, the title and the buttons are in one row. */
const onItsSide: CSSObject = {
  height: WINDOW_HEIGHT,
  [`${PASTE}, ${LIBRARY}`]: { height: WINDOW_HEIGHT },
  maxHeight: WINDOW_HEIGHT,
  borderRadius: 0,
  gridTemplate: `
    "tools title close foot" minmax(56px, auto)
    "about about about about" auto
    "body body body body" minmax(0, 1fr) / auto minmax(0, 1fr) auto auto`,
  '&[data-dividers]': { padding: `0 ${side('right')} 8px ${side('left')}` },
  '&[data-dividers] > :nth-child(n)': { padding: 4, background: 'none' },
  // Its own margin, so the first step, which has no way back, keeps the title at the edge.
  [part('tools')]: { marginInlineEnd: 10 },
  // The buttons have a way out already, and the row has no room for two.
  [`&:has([data-overlay="foot"] button) [data-overlay="close"]`]: { display: 'none' },
};

/** The panel every step of adding a lesson is in. */
export const AddPanel = styled(Dialog)(({ theme }) => ({
  background: theme.maker.surface.actionSecondary,
  ...head(theme),
  ...sections(theme),
  ...narrow,
  '&[data-size="lg"]': {
    width: 'min(1080px,100%)',
    [theme.breakpoints.up('sm')]: {
      '@media (min-height: 500px)': { height: 'min(540px,calc(100dvh - 64px))' },
    },
  },
  [PASTE]: { height: 'min(628px,calc(100dvh - 64px))' },
  borderRadius: theme.maker.corner.container,
  [theme.breakpoints.down('sm')]: {
    ...phone,
    [PASTE]: { height: WINDOW_HEIGHT },
    '@media (min-height:500px)': {
      '& [data-overlay="foot"]:has([data-initial])': { display: 'none' },
    },
  },
  [LIBRARY]: {
    [theme.breakpoints.up('sm')]: { height: 'min(790px, calc(100dvh - 64px))' },
    '@media (min-height: 500px)': {
      '& [data-overlay="body"]': { display: 'flex', flexDirection: 'column', overflow: 'hidden' },
      '&[data-dividers] > :nth-child(2)': { paddingBottom: 0 },
      '& [data-in-dialog], & [data-library]': {
        display: 'flex',
        flexDirection: 'column',
        flex: 1,
        minHeight: 0,
      },
      '& [data-library] > *': { flex: 1, minHeight: 0 },
    },
  },
  [SHORT_SCREEN]: onItsSide,
}));
