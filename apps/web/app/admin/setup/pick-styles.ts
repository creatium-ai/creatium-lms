'use client';

import { styled } from '@mui/material/styles';
import { SETUP } from '../_look/words';
import { PHONE } from './setup-styles';

const TICK =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='white' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 12.5 4 4 8-9'/%3E%3C/svg%3E\")";

export const Picks = styled('div')({
  flex: 1,
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(0, 1fr))',
  gridAutoFlow: 'column',
  gridAutoColumns: 'minmax(0, 1fr)',
  gap: 16,
  marginTop: 32,
  [PHONE]: {
    flex: 'none',
    gridAutoFlow: 'row',
    gridTemplateColumns: '100%',
    gap: 14,
    marginTop: 26,
  },
});

/** On a phone each choice is a row with a small picture. */
const ROW = {
  flexDirection: 'row',
  alignItems: 'center',
  padding: 10,
  paddingRight: 44,
  '& > i': { flex: 'none', width: 84, minHeight: 0, height: 80, borderRadius: 13 },
  '& > span': { margin: '0 0 0 16px', fontSize: 15.5 },
  '&:has(:checked)::after': {
    top: 'calc(50% - 12px)',
    right: 12,
    width: 24,
    height: 24,
    backgroundSize: '16px',
  },
} as const;

const COVER = {
  position: 'absolute',
  inset: 0,
  width: '100%',
  height: '100%',
  margin: 0,
  opacity: 0,
  cursor: 'pointer',
} as const;

/** Where the tick of the chosen one is. */
const CORNER = {
  content: '""',
  position: 'absolute',
  top: 20,
  right: 20,
  width: 28,
  height: 28,
  borderRadius: 999,
} as const;

/** The whole card is the choice; its circle is only there for the keyboard. */
export const Pick = styled('label')(({ theme: { maker } }) => ({
  position: 'relative',
  display: 'flex',
  flexDirection: 'column',
  minWidth: 0,
  padding: '10px 10px 18px',
  border: `1px solid ${SETUP.glassLine}`,
  borderRadius: 22,
  background: `color-mix(in srgb, ${maker.scale.paper.white} 45%, transparent)`,
  cursor: 'pointer',
  '&:hover, &:has(:checked)': { background: maker.scale.paper.white },
  '&:has(:checked)': {
    borderColor: maker.surface.action,
    outline: `1px solid ${maker.surface.action}`,
  },
  '&:has(:focus-visible)': { outline: `3px solid ${maker.border.focused}`, outlineOffset: 2 },
  '& > i': { flex: 1, minHeight: 150, borderRadius: 14, background: 'center / cover no-repeat' },
  '& > span': {
    margin: '15px 8px 0',
    fontSize: 16,
    fontWeight: 500,
    letterSpacing: '-0.02em',
    color: maker.surface.action,
  },
  '& > input': COVER,
  '&:has(:checked)::after': {
    ...CORNER,
    background: `${maker.surface.action} ${TICK} center / 18px no-repeat`,
  },
  [PHONE]: ROW,
  // The narrowest phones: a smaller picture, so the words keep to two lines.
  '@media (max-width: 340px)': {
    paddingRight: 38,
    '& > i': { width: 60 },
    '& > span': { marginLeft: 12 },
  },
}));
