'use client';

import { styled, type CSSObject, type Theme } from '@mui/material/styles';
import { makerTokens as t, WINDOW_TOP } from '@open-lms/maker-ui';

export const NARROW = '@media (max-width: 799.95px)';
export const TARGET = 36;
export const TOUCH = 44;
export const COARSE = '@media (pointer: coarse)';

export const ring = (theme: Theme): CSSObject => ({
  '&:focus-visible': { outline: `2px solid ${theme.maker.border.focused}`, outlineOffset: 1 },
});
export const Screen = styled('div')({
  position: 'absolute',
  inset: `${WINDOW_TOP} 0 0`,
  overflowY: 'auto',
  background: t.teal['50'],
  outline: 0,
});

export const LoadingBar = styled('header')({
  display: 'grid',
  gridTemplateAreas: '"state done"',
  alignItems: 'center',
  padding: t.space.md,
  background: t.paper.white,
});

export const State = styled('div')(({ theme }) => ({
  ...theme.typography.bodySm,
  gridArea: 'state',
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: '2px 12px',
  minWidth: 0,
  color: theme.maker.text.secondary,
}));

export const Note = styled('span')({
  // A name can be long. It is cut, so that the bar keeps its height.
  '&[data-named]': {
    display: '-webkit-box',
    WebkitBoxOrient: 'vertical',
    WebkitLineClamp: 2,
    overflow: 'hidden',
    overflowWrap: 'anywhere',
    minWidth: 0,
  },
});

export const Out = styled('div')({
  gridArea: 'done',
  justifySelf: 'end',
});

export const glass = (theme: Theme): CSSObject => {
  const { edge } = theme.maker.additive.card;
  return { border: `1px solid ${edge}`, background: theme.maker.surface.card, borderRadius: 12 };
};

export const Desk = styled('div')({ display: 'grid', gap: 8, minWidth: 0 });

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
  boxSizing: 'border-box',
  minHeight: '100dvh',
  marginBottom: t.controlHeight.lg,
  border: `${theme.maker.borderWidth.default}px solid ${theme.maker.border.default}`,
  background: t.paper.white,
  borderRadius: t.corner.checkbox,
  paddingBlock: 5 * t.space.md,
  paddingInline: 3 * t.space.xl,
  cursor: 'text',
  [NARROW]: {
    padding: theme.spacing(7, 5, 15),
    marginBottom: t.space.lg,
  },
}));

export const Title = styled('textarea')(({ theme }) => ({
  display: 'block',
  border: 0,
  outline: 0,
  resize: 'none',
  background: 'transparent',
  fontFamily: 'inherit',
  fontWeight: t.fontWeight.medium,
  color: theme.maker.scale.teal['700'],
  '&::placeholder': { color: theme.maker.text.secondary, opacity: 0.6 },
}));

export const Center = styled('div')({
  display: 'grid',
  placeContent: 'center',
  justifyItems: 'center',
  gap: 16,
  minHeight: '100dvh',
});
