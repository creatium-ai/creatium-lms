'use client';

import { styled, type CSSObject } from '@mui/material/styles';
import { DESKTOP } from './setup-styles';

/** One mark for each step: a dot, and a longer gold one where you are. The names are read out. */
export const Progress = styled('ol')(({ theme: { maker } }) => ({
  position: 'relative',
  display: 'flex',
  justifyContent: 'center',
  gap: 8,
  padding: 0,
  margin: 0,
  listStyle: 'none',
  '& li': { width: 7, height: 7, background: maker.scale.stone['300'], borderRadius: 4 },
  '& li[data-done]': { background: maker.scale.gold['400'] },
  '& li[aria-current]': { width: 26, background: maker.scale.gold['400'] },
  '& li span': {
    position: 'absolute',
    clipPath: 'inset(50%)',
    width: 1,
    height: 1,
    overflow: 'hidden',
  },
  [DESKTOP]: { marginTop: 'auto' },
}));

export const Choices = styled('div')({
  display: 'grid',
  gap: 12,
  [DESKTOP]: { '&:has(img)': { gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 16 } },
});

/** Beside each other where each has a picture; without one they stay rows. */
const pictured = {
  position: 'relative',
  display: 'block',
  padding: '10px 10px 22px',
  borderRadius: 22,
  textAlign: 'center',
  // The whole card shows the choice, so its circle is only there for the keyboard.
  '& input': { position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0 },
  '& img': {
    width: '100%',
    height: 'auto',
    aspectRatio: '16 / 9',
    marginBottom: 14,
  },
} satisfies CSSObject;

/** The circle leads where there is no picture. */
const row: CSSObject = {
  gridTemplateColumns: '24px minmax(0, 1fr)',
  '& input': { order: -1 },
};

export const Choice = styled('label')(({ theme: { maker } }) => ({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr) 24px',
  alignItems: 'center',
  gap: 16,
  cursor: 'pointer',
  padding: 18,
  borderRadius: 18,
  border: `1px solid ${maker.border.default}`,
  background: maker.surface.card,
  '&:hover': { borderColor: maker.border.bold },
  '&:has(:checked)': {
    borderColor: maker.border.selected,
    outline: `1px solid ${maker.border.selected}`,
  },
  '&:has(:focus-visible)': { outline: `3px solid ${maker.border.focused}`, outlineOffset: 2 },
  '& input': {
    margin: 0,
    width: 24,
    height: 24,
    accentColor: maker.surface.action,
    cursor: 'inherit',
  },
  '&:has(:disabled)': { cursor: 'progress' },
  '&:has(img)': {
    gridTemplateColumns: '76px minmax(0, 1fr) 24px',
    paddingBlock: 12,
    paddingLeft: 12,
  },
  '& img': {
    display: 'block',
    width: 76,
    height: 76,
    objectFit: 'cover',
    objectPosition: '50% 25%',
    borderRadius: 12,
  },
  '&:not(:has(img))': row,
  [DESKTOP]: { padding: '18px 22px', borderRadius: 22, '&:has(img)': pictured },
}));

/** "Recommended" on the edge of a card with a picture. */
const overCard: CSSObject = {
  position: 'absolute',
  top: 0,
  left: '50%',
  transform: 'translate(-50%, -50%)',
  padding: '6px 12px',
  borderRadius: 999,
  fontSize: 12,
  lineHeight: 1,
  whiteSpace: 'nowrap',
};

export const Words = styled('span')(({ theme: { maker } }) => ({
  display: 'grid',
  alignContent: 'start',
  gap: 5,
  fontSize: 14,
  lineHeight: 1.45,
  color: maker.text.secondary,
  '& strong': { fontWeight: 500, fontSize: 15.5, color: maker.scale.teal['700'] },
  '& em': { fontSize: 13, fontStyle: 'normal', fontWeight: 500, color: maker.scale.gold['700'] },
  // In a row, "Recommended" is at its end.
  '&:first-child': {
    gridTemplateColumns: 'minmax(0, 1fr) auto',
    columnGap: 12,
    '& strong, & strong + span': { gridColumn: 1 },
    '& em': {
      gridColumn: 2,
      gridRow: '1 / span 2',
      alignSelf: 'center',
      padding: '5px 11px',
      borderRadius: 999,
      fontSize: 12,
      color: maker.scale.teal['700'],
      background: maker.scale.teal['100'],
    },
  },
  [DESKTOP]: {
    gap: 4,
    '& strong': { fontSize: 17, lineHeight: 1.3 },
    'img + & em': { ...overCard, color: maker.text.onAction, background: maker.scale.gold['700'] },
  },
}));
