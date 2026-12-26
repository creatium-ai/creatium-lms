'use client';

import { styled } from '@mui/material/styles';
import { ShellLink } from '../../admin/_ui/parts';
import { BUTTON_CORNER, FILL, GLASS_EDGE, ON_FILL, TEAL } from './tones';

// Where the theme's frame has its phone layout, with the menu at the bottom.
const PHONE = '@media (width < 700px)';
const TALL = 54;

/** On a phone they stay in reach of the thumb: the frame leaves its menu out for `data-in-reach`. */
export const StepsRow = styled('nav')(({ theme }) => ({
  display: 'flex',
  flex: 'none',
  gap: theme.maker.space.sm,
  [PHONE]: {
    position: 'fixed',
    zIndex: 3,
    insetInline: 'max(20px, env(safe-area-inset-left)) max(20px, env(safe-area-inset-right))',
    bottom: 'calc(16px + env(safe-area-inset-bottom))',
    // The open list has the next lesson in it, and needs the room. Once this one is done, the way
    // on stands above the list instead.
    '*:has(> [data-curriculum] > [data-open="true"]) &': {
      display: 'none',
      '&[data-done="true"]': { position: 'static', display: 'flex', flex: '1 1 100%' },
    },
  },
}));

/** A link in the look of a button: the way on is the main one. */
export const Step = styled(ShellLink)(({ theme }) => ({
  ...theme.typography.buttonMd,
  boxSizing: 'border-box',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: theme.maker.space.xxs,
  minHeight: 48,
  paddingInline: theme.maker.space.lg,
  fontSize: 16,
  fontWeight: 500,
  whiteSpace: 'nowrap',
  textDecoration: 'none',
  color: TEAL,
  background: 'var(--step, #fffdf7)',
  border: GLASS_EDGE,
  borderRadius: BUTTON_CORNER,
  '& svg': { flex: 'none' },
  '&:hover': { background: 'var(--step-hover, #fff)' },
  '&[data-main="true"]': {
    color: ON_FILL,
    background: FILL,
    borderColor: FILL,
    '&:hover': { background: 'var(--teal-mid)' },
  },
  '&:focus-visible': { outline: `2px solid ${theme.maker.border.focused}`, outlineOffset: 2 },
  '@media (width >= 700px)': { '& svg': { display: 'none' } },
  [PHONE]: {
    flex: '1 1 0',
    minHeight: TALL,
    // Beside the next one, the way back is only its arrow.
    '&[data-back]:not(:only-child)': {
      flex: `0 0 ${TALL}px`,
      padding: 0,
      '& span': { display: 'none' },
    },
  },
}));
