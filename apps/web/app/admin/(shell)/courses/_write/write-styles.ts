'use client';

import { styled, type CSSObject, type Theme } from '@mui/material/styles';
import { pageText } from '../../../../_page/page-styles';
import { GROUND_SIZE } from '../../../_look/ground';
import makerGround from '../../../_ui/maker-ground.webp';

const SHEET = 820;
const TARGET = 36;
const TOUCH = 44;
const WIDE = '@media (min-width: 1100px)';
const COARSE = '@media (pointer: coarse)';

const ring = (theme: Theme): CSSObject => ({
  '&:focus-visible': { outline: `2px solid ${theme.maker.border.focused}`, outlineOffset: 1 },
});
const ground = (theme: Theme): string =>
  `${theme.maker.surface.page} url(${makerGround.src}) center top / ${GROUND_SIZE} fixed`;

/** Over everything, on the admin area's own ground. */
export const Screen = styled('div')(({ theme }) => ({
  position: 'absolute',
  inset: 0,
  overflowY: 'auto',
  background: ground(theme),
  outline: 0,
}));

/** The words of the state, the tools and the way out: beside each other where there is room. */
export const Bar = styled('header')(({ theme }) => ({
  position: 'sticky',
  top: 0,
  zIndex: 2,
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr) auto',
  gridTemplateAreas: '"state done" "tools tools"',
  alignItems: 'center',
  gap: 10,
  padding: '12px max(16px, env(safe-area-inset-left)) 10px',
  background: ground(theme),
  [WIDE]: {
    gridTemplateColumns: `minmax(0, 1fr) minmax(0, ${SHEET}px) minmax(0, 1fr)`,
    gridTemplateAreas: '"state tools done"',
    // The state and the way out stay where they are when a tool asks for something.
    alignItems: 'start',
    padding: '16px 24px 12px',
  },
}));

export const State = styled('div')(({ theme }) => ({
  ...theme.typography.bodySm,
  gridArea: 'state',
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: '2px 12px',
  minWidth: 0,
  color: theme.maker.text.secondary,
  [WIDE]: { minHeight: 48 },
}));

export const Out = styled('div')({
  gridArea: 'done',
  justifySelf: 'end',
  [WIDE]: { paddingTop: 4 },
});

const glass = (theme: Theme): CSSObject => {
  const { edge } = theme.maker.additive.card;
  return { border: `1px solid ${edge}`, background: theme.maker.surface.card, borderRadius: 12 };
};

export const Desk = styled('div')({ gridArea: 'tools', display: 'grid', gap: 8, minWidth: 0 });

export const Toolbar = styled('div')(({ theme }) => ({
  ...glass(theme),
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  minWidth: 0,
  padding: 5,
  overflowX: 'auto',
  scrollbarWidth: 'none',
  '&::-webkit-scrollbar': { display: 'none' },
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
}));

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
  '&:hover:enabled:not([aria-pressed="true"])': { background: theme.maker.surface.overlay },
  '&[aria-pressed="true"]': {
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

export const Panel = styled('form')(({ theme }) => ({
  ...glass(theme),
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: 8,
  padding: 8,
}));

export const Field = styled('input')(({ theme }) => ({
  ...theme.typography.body,
  boxSizing: 'border-box',
  flex: '1 1 220px',
  minWidth: 0,
  height: TARGET,
  paddingInline: 10,
  border: `1px solid ${theme.maker.border.default}`,
  borderRadius: 8,
  background: theme.maker.surface.card,
  color: theme.maker.text.primary,
  '&::placeholder': { color: theme.maker.text.secondary, opacity: 1 },
  '&[aria-invalid]': { borderColor: theme.maker.border.danger },
  ...ring(theme),
  [COARSE]: { height: TOUCH, fontSize: 16 },
}));

/** A word that can be pressed, beside something that matters more. */
export const Quiet = styled('button')(({ theme }) => ({
  ...theme.typography.label,
  minHeight: 32,
  paddingInline: 8,
  border: 0,
  borderRadius: 8,
  background: 'transparent',
  color: theme.maker.scale.teal['700'],
  cursor: 'pointer',
  '&:hover': { background: theme.maker.surface.overlay },
  ...ring(theme),
  [COARSE]: { minHeight: TOUCH },
}));

export const Bad = styled('p')(({ theme }) => ({
  ...theme.typography.bodySm,
  flex: '1 0 100%',
  margin: 0,
  paddingInline: 4,
  color: theme.maker.status.error.fg,
}));

export const Sheet = styled('div')(({ theme }) => ({
  ...glass(theme),
  boxSizing: 'border-box',
  width: `min(${SHEET}px, 100% - 32px)`,
  minHeight: 'calc(100dvh - 130px)',
  margin: '0 auto 48px',
  padding: '56px 64px 80px',
  borderRadius: 20,
  background: theme.maker.surface.card,
  cursor: 'text',
  [theme.breakpoints.down('sm')]: { padding: '28px 20px 60px', marginBottom: 24 },
}));

export const Title = styled('textarea')(({ theme }) => ({
  display: 'block',
  width: '100%',
  margin: '0 0 22px',
  padding: 0,
  border: 0,
  outline: 0,
  resize: 'none',
  overflow: 'hidden',
  fieldSizing: 'content',
  background: 'transparent',
  fontFamily: 'inherit',
  fontSize: 36,
  fontWeight: 500,
  lineHeight: 1.2,
  letterSpacing: '-0.04em',
  color: theme.maker.scale.teal['700'],
  '&::placeholder': { color: theme.maker.text.secondary, opacity: 0.6 },
  [theme.breakpoints.down('sm')]: { fontSize: 28 },
}));

export const Words = styled('div')(({ theme }) => ({
  '& .ProseMirror': {
    ...pageText(theme),
    minHeight: '46dvh',
    outline: 0,
    '& figure': { margin: '1.5em 0' },
    '& figure[data-chosen] > :first-child': {
      outline: `3px solid ${theme.maker.scale.gold['400']}`,
      outlineOffset: 2,
    },
    '& > .is-empty:only-child::before': {
      content: 'attr(data-placeholder)',
      float: 'left',
      height: 0,
      color: theme.maker.text.secondary,
      pointerEvents: 'none',
    },
  },
}));

/** Under a chosen picture or video. */
export const Chosen = styled('div')({ display: 'flex', gap: 8, marginTop: 10 });

export const Center = styled('div')({
  display: 'grid',
  placeContent: 'center',
  justifyItems: 'center',
  gap: 16,
  minHeight: '100dvh',
});
