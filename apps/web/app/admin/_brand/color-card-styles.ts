'use client';

import { styled } from '@mui/material/styles';

export const PHONE = '@media (max-width: 859.95px)';

/** The finger's room around the slim hue bar. */
const REACH = 14;

/** Our picker, a little larger than the design system draws it, so a finger can work it. */
export const Card = styled('div')(({ theme: { maker } }) => ({
  display: 'grid',
  gap: 14,
  boxSizing: 'border-box',
  width: 304,
  padding: 18,
  '& [data-shade-area]': { height: 172, borderRadius: 14 },
  '& [data-shade-area] > span': { width: 24, height: 24, borderWidth: 3 },
  '& [data-hue-slider]': { height: 16, margin: `${REACH}px 0` },
  '& [data-hue-slider]::before': { content: '""', position: 'absolute', inset: `-${REACH}px 0` },
  '& [data-hue-slider] > span': { width: 24, height: 24 },
  '& [data-preview-swatch]': { display: 'none' },
  '& input': { height: 44, borderRadius: 12, fontSize: 16 },
  '& [role="radiogroup"]': { gap: 12 },
  '& [role="radio"]': { width: 44, height: 44, borderRadius: '50%' },
  '& > button': { minHeight: 44 },
  '& button:focus-visible': { outline: `3px solid ${maker.border.focused}`, outlineOffset: 2 },
  [PHONE]: { width: 'auto', padding: '22px 20px max(22px, env(safe-area-inset-bottom, 0px))' },
}));

/** A picture of a button, not one: small, beside the words that say so. */
export const Sample = styled('div')(({ theme }) => ({
  ...theme.typography.bodySm,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 10,
  color: theme.maker.text.secondary,
  '& > i': {
    ...theme.typography.caption,
    fontStyle: 'normal',
    fontWeight: 600,
    padding: '6px 14px',
    borderRadius: 999,
  },
}));

export const Note = styled('p')(({ theme }) => ({
  ...theme.typography.bodySm,
  margin: 0,
  color: theme.maker.text.secondary,
}));
