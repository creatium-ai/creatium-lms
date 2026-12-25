'use client';

import { styled } from '@mui/material/styles';
import { ShellLink } from '../../admin/_ui/parts';
// Where the theme's frame has its phone layout, with the menu at the bottom.
import { BELOW_TABLET } from './Outline.styles';
import { FILL, ON_FILL, TEAL, tealAt } from './tones';

const TALL = 52;

/** On a phone they stay in reach of the thumb: the frame leaves its menu out for `data-in-reach`. */
export const StepsRow = styled('nav')({
  display: 'flex',
  flex: 'none',
  gap: 10,
  [BELOW_TABLET]: {
    position: 'fixed',
    zIndex: 3,
    insetInline: 'max(16px, env(safe-area-inset-left)) max(16px, env(safe-area-inset-right))',
    bottom: 'calc(16px + env(safe-area-inset-bottom))',
  },
});

/** A link in the look of a button: the way on is the main one once this lesson is done. */
export const Step = styled(ShellLink)(({ theme }) => ({
  boxSizing: 'border-box',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 8,
  minHeight: 46,
  padding: '0 22px',
  fontSize: 15,
  fontWeight: 500,
  lineHeight: '22px',
  whiteSpace: 'nowrap',
  textDecoration: 'none',
  color: TEAL,
  background: 'rgb(255 255 255 / 70%)',
  border: `1px solid ${tealAt(22)}`,
  borderRadius: 10,
  '& svg': { flex: 'none' },
  '&:hover': { background: '#fff' },
  '&[data-main="true"]': {
    color: ON_FILL,
    background: FILL,
    borderColor: FILL,
    '&:hover': { background: 'var(--teal-mid)' },
  },
  '&:focus-visible': { outline: `2px solid ${theme.maker.border.focused}`, outlineOffset: 2 },
  [BELOW_TABLET]: {
    flex: '1 1 0',
    minHeight: TALL,
    borderRadius: 12,
    '&:not([data-main="true"])': { background: 'var(--glass-solid)' },
    // Beside the next one, the way back is only its arrow.
    '&[data-back]:not(:only-child)': {
      flex: `0 0 ${TALL}px`,
      padding: 0,
      '& span': { display: 'none' },
    },
  },
}));
