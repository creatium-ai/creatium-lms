'use client';

import { styled } from '@mui/material/styles';
import { makerTokens as t } from '@open-lms/maker-ui';
import { COARSE, NARROW, ring, TARGET, TOUCH } from './write-styles';

const on = { background: t.teal['50'], color: t.teal['700'] };

export const Toolbar = styled('div')({
  position: 'relative',
  display: 'flex',
  alignItems: 'center',
  minWidth: 0,
  paddingBlock: t.space.xxs,
  '& svg': { width: t.iconSize.sm, height: t.iconSize.sm },
  '& button[aria-pressed="true"], & button[aria-expanded="true"]': on,
  '@media (pointer: fine)': {
    '& button[aria-label]': { width: t.controlHeight.sm, height: t.controlHeight.sm },
    '& select': { height: t.controlHeight.sm },
  },
});

export const Tools = styled('div')({
  display: 'flex',
  position: 'relative',
  alignItems: 'center',
  flex: 'none',
  paddingInline: t.space.xxs,
  gap: t.space.xxs,
  '& + &::before': {
    content: '""',
    position: 'absolute',
    insetInlineStart: 0,
    insetBlock: t.space.xxs,
    width: t.borderWidth.default,
    background: t.border.default,
  },
  '&[data-group="style"] select': {
    [NARROW]: { width: 'min(22vw, 12ch)' },
  },
  // Keep the touch targets full size on the smallest phones.
  '@media (max-width: 359.95px)': { paddingInline: 1, gap: 1 },
  '&[data-group="more"]': { marginInlineStart: 'auto' },
});

// Keep the same intrinsic widths here as in the row, even when closed.
export const Overflow = styled('div')({
  position: 'absolute',
  insetInlineEnd: 0,
  top: '100%',
  zIndex: 1,
  display: 'flex',
  alignItems: 'center',
  flexWrap: 'wrap',
  rowGap: t.space.xs,
  '& > button': { flex: 'none' },
  width: 'max-content',
  maxWidth: 'min(100%, 32rem)',
  maxHeight: '60dvh',
  overflow: 'auto',
  boxSizing: 'border-box',
  padding: t.space.xs,
  border: `${t.borderWidth.default}px solid ${t.border.default}`,
  borderRadius: t.corner.overlay,
  background: t.paper.white,
  boxShadow: t.shadows.overlay,
  '&[aria-hidden="true"]': { visibility: 'hidden', maxHeight: 0, paddingBlock: 0, border: 0 },
});

export const Tool = styled('button')(({ theme }) => ({
  display: 'grid',
  placeItems: 'center',
  width: TARGET,
  height: TARGET,
  padding: 0,
  border: 0,
  borderRadius: t.corner.controlSm,
  background: 'transparent',
  color: theme.maker.text.primary,
  cursor: 'pointer',
  '&:hover:enabled:not([aria-pressed="true"], [aria-expanded="true"])': {
    background: theme.maker.surface.overlay,
  },
  '&[aria-pressed="true"], &[aria-expanded="true"]': on,
  '&:disabled': { color: theme.maker.text.disabled, cursor: 'default' },
  ...ring(theme),
  [COARSE]: { width: TOUCH, height: TOUCH },
}));

export const Style = styled('select')(({ theme }) => ({
  ...theme.typography.label,
  flex: 'none',
  height: TARGET,
  paddingInline: t.space.xxs,
  border: 0,
  borderRadius: t.corner.controlSm,
  background: 'transparent',
  color: theme.maker.text.primary,
  cursor: 'pointer',
  '&:hover': { background: theme.maker.surface.overlay },
  ...ring(theme),
  [COARSE]: { height: TOUCH, fontSize: theme.typography.body.fontSize },
}));
