'use client';

import { styled } from '@mui/material/styles';
import { QUIET_LINE, reach } from '../_entry/entry-styles';
import { SOFT } from '../_look/words';
import { ShellLink } from '../_ui/parts';
import { glass, PHONE } from './setup-styles';

const BOX = 'border-box';

export const Middle = styled('main')({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr)',
  placeItems: 'center',
  minHeight: '100dvh',
  boxSizing: BOX,
  padding: '32px 20px',
});

export const Card = styled('div')(({ theme }) => ({
  ...glass(theme),
  boxSizing: BOX,
  width: '100%',
  maxWidth: 720,
  padding: '12px 12px 40px',
  borderRadius: 28,
  textAlign: 'center',
  '& h1': { marginTop: 38, fontSize: 38 },
  [PHONE]: { padding: '10px 10px 28px', '& h1': { marginTop: 28, fontSize: 28 } },
}));

export const Frame = styled('div')({
  height: 'clamp(230px, 100dvh - 470px, 366px)',
  [PHONE]: { height: 'clamp(300px, 100dvh - 330px, 392px)' },
});

export const NotSaved = styled('div')({
  display: 'grid',
  gap: 10,
  maxWidth: 520,
  margin: '18px auto 0',
  textAlign: 'start',
  // Not hidden, or a screen reader would miss the words that come into it.
  '&:empty': { position: 'absolute', margin: 0 },
  [PHONE]: { maxWidth: 'none', '&:not(:empty)': { margin: '16px 14px 0' } },
});

export const Address = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  justifyContent: 'center',
  alignItems: 'center',
  gap: '2px 14px',
  marginTop: 14,
  fontSize: 16,
  lineHeight: 1.55,
  color: SOFT,
  '& > span': { minWidth: 0, overflowWrap: 'anywhere' },
  // A link in the line, and not a button beside it.
  '&& > button': {
    ...reach(6),
    height: 'auto',
    minHeight: 0,
    padding: '6px 2px',
    border: 0,
    borderRadius: 4,
    fontSize: 14,
    lineHeight: 1.55,
    fontWeight: 450,
    letterSpacing: 0,
    color: theme.maker.surface.action,
    textDecoration: 'underline',
    ...QUIET_LINE,
    '& svg': { display: 'none' },
  },
  [PHONE]: { gap: '2px 10px', marginTop: 10, fontSize: 15, '&& > button': { fontSize: 14 } },
}));

/** The course that nobody has yet, in a line like that of the address. */
export const Unassigned = styled('div')({
  display: 'flex',
  flexWrap: 'wrap',
  justifyContent: 'center',
  alignItems: 'center',
  gap: '2px 14px',
  margin: '14px 14px 0',
  fontSize: 16,
  lineHeight: 1.55,
  color: SOFT,
  // Not hidden, or a screen reader would miss the words that come into it.
  '&:empty': { margin: 0 },
  [PHONE]: { gap: '2px 10px', fontSize: 15, '&:not(:empty)': { marginTop: 10 } },
});

export const Ways = styled('div')({
  display: 'flex',
  justifyContent: 'center',
  alignItems: 'center',
  gap: 24,
  marginTop: 30,
  [PHONE]: { flexDirection: 'column', gap: 12, margin: '24px 14px 0' },
});

export const Open = styled(ShellLink)(({ theme: { maker, typography } }) => ({
  ...typography.buttonMd,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  boxSizing: BOX,
  minHeight: 48,
  letterSpacing: 0,
  padding: '0 31px',
  borderRadius: 12,
  background: maker.surface.action,
  color: maker.scale.paper.white,
  textDecoration: 'none',
  '&:hover': { background: maker.surface.actionHover },
  [PHONE]: { width: '100%' },
}));

export const Other = styled(ShellLink)(({ theme: { maker, typography } }) => ({
  ...typography.buttonMd,
  display: 'inline-flex',
  alignItems: 'center',
  ...reach(6),
  padding: '6px 2px',
  fontSize: 14,
  lineHeight: 1.55,
  fontWeight: 450,
  letterSpacing: 0,
  color: maker.surface.action,
  ...QUIET_LINE,
}));
