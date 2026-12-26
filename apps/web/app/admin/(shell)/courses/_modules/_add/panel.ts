'use client';

import { alpha, styled, type CSSObject, type Theme } from '@mui/material/styles';
import { Dialog, SHORT_SCREEN } from '@open-lms/maker-ui';
import { IN_LIBRARY, inLibrary } from './library-panel';

const part = (name: string): string => `& [data-overlay="${name}"]`;

/** A little of the brand's teal at the top, gone by the middle of the panel. */
const wash = ({ maker }: Theme): CSSObject => ({
  background: `linear-gradient(${alpha(maker.scale.teal['100'], 0.32)}, ${alpha(
    maker.scale.teal['50'],
    0.6,
  )} 46%, transparent), ${maker.surface.overlay}`,
});

/** The way back is before the title. In the page it comes after it, as all of a dialog's tools do. */
const head: CSSObject = {
  [part('head')]: { alignItems: 'center', gap: 14 },
  [part('tools')]: { order: -1, '&:empty': { display: 'none' } },
  [part('title')]: { fontSize: 25, lineHeight: 1.2 },
};

const sections = (theme: Theme): CSSObject => ({
  '&[data-dividers] > *': { paddingInline: 32 },
  '&[data-dividers] > :first-child': { padding: '28px 32px 14px', borderBottom: 0 },
  '&[data-dividers] > :nth-child(2)': { paddingBlock: '12px 28px' },
  '&[data-dividers] > :nth-child(3)': {
    padding: '18px 24px 18px 28px',
    borderColor: alpha(theme.maker.scale.teal['700'], 0.12),
    background: alpha(theme.maker.surface.card, 0.5),
    borderRadius: '0 0 28px 28px',
  },
});

/** A phone keeps a strip of the page above it, so it reads as something over that page. */
const phone: CSSObject = {
  alignSelf: 'end',
  height: 'calc(100dvh - 24px)',
  maxHeight: 'calc(100dvh - 24px)',
  borderRadius: '28px 28px 0 0',
  [part('title')]: { fontSize: 23 },
  '&[data-dividers] > *': { paddingInline: 20 },
  '&[data-dividers] > :first-child': { padding: '16px 12px 8px 20px' },
  '&[data-dividers] > :nth-child(2)': { paddingBlock: '10px 24px' },
  '&[data-dividers] > :nth-child(3)': {
    padding: '16px 20px max(20px, env(safe-area-inset-bottom, 0px))',
    borderRadius: 0,
  },
};

/** A long address in one of its parts is cut there. Without this it makes the panel wider than the page. */
const narrow: CSSObject = { minWidth: 0, '& > *': { minWidth: 0 } };

const side = (name: 'left' | 'right'): string => `max(20px, env(safe-area-inset-${name}, 0px))`;

/** A phone on its side: the way back, the title and the buttons are in one row. */
const onItsSide: CSSObject = {
  height: '100dvh',
  maxHeight: '100dvh',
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
  ...wash(theme),
  ...head,
  ...sections(theme),
  ...narrow,
  width: 'min(760px, 100%)',
  borderRadius: 28,
  [theme.breakpoints.down('sm')]: phone,
  [IN_LIBRARY]: inLibrary(theme),
  [SHORT_SCREEN]: onItsSide,
}));
