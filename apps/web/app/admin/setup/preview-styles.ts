'use client';

import { styled } from '@mui/material/styles';
import { SETUP, SOFT } from '../_look/words';
import { PHONE } from './setup-styles';

/** The company's own LMS, small. Its colors come in as `--brand`, `--on` and `--word`. */
export const Mini = styled('div')({
  position: 'relative',
  display: 'flex',
  flexDirection: 'column',
  height: '100%',
  boxSizing: 'border-box',
  border: `1px solid ${SETUP.line}`,
  borderRadius: 18,
  overflow: 'hidden',
  background: SETUP.paper,
  textAlign: 'left',
  '& *': { transition: 'background-color 0.35s, color 0.35s' },
  [PHONE]: { '[data-side] &': { border: 0 } },
});

const PHONE_BAR = 40;

export const Bar = styled('div')({
  flex: 'none',
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr) auto',
  alignItems: 'center',
  gap: 10,
  height: 62,
  padding: '0 20px',
  '[data-large] &': { gridTemplateColumns: 'minmax(0, 1fr) auto minmax(0, 1fr)' },
  '&&& > :last-child': {
    justifySelf: 'end',
    width: 32,
    height: 32,
    background: 'var(--accent)',
    color: 'var(--on-accent)',
    fontSize: 13,
    fontWeight: 500,
  },
  [PHONE]: {
    height: 52,
    padding: '0 16px',
    '[data-side] &': { height: PHONE_BAR, padding: '0 12px' },
    '[data-side] &&& > :last-child': { width: 28, height: 28 },
    '[data-large] &': { gridTemplateColumns: 'minmax(0, 1fr) auto' },
  },
});

export const Company = styled('span')({
  display: 'flex',
  alignItems: 'center',
  gap: 9,
  minWidth: 0,
  whiteSpace: 'nowrap',
  '& > span': { overflow: 'hidden', textOverflow: 'ellipsis' },
  fontSize: 15,
  fontWeight: 600,
  letterSpacing: '-0.03em',
  color: 'var(--word)',
  '& img': { display: 'block', maxHeight: 28, maxWidth: 140, objectFit: 'contain' },
  [PHONE]: { '[data-side] & img': { maxHeight: 22, maxWidth: 110 } },
});

export const Menu = styled('span')({
  display: 'none',
  gap: 4,
  fontSize: 13,
  color: SOFT,
  '[data-large] &': { display: 'flex' },
  '& i': { padding: '6px 14px', borderRadius: 999, fontStyle: 'normal' },
  '& i:first-of-type': { background: 'var(--brand)', color: 'var(--on)' },
  [PHONE]: { '[data-large] &': { display: 'none' } },
});

export const Hero = styled('div')({
  flex: 1,
  display: 'flex',
  flexDirection: 'column',
  minHeight: 0,
  margin: '0 12px 12px',
  borderRadius: 14,
  overflow: 'hidden',
  background: 'var(--brand)',
  color: 'var(--on)',
  '[data-large] &': { flexDirection: 'row-reverse' },
  [PHONE]: {
    margin: '0 8px 8px',
    '[data-side] &': { margin: 0 },
    '[data-large] &': { flexDirection: 'column' },
  },
});

export const Picture = styled('div')({
  flex: 1,
  minWidth: 0,
  minHeight: 0,
  background: 'center / cover no-repeat',
  '[data-large] &': { flexGrow: 1.25 },
});

export const Words = styled('div')({
  flex: 'none',
  padding: '24px 24px 26px',
  '& b': {
    display: 'block',
    fontSize: 25,
    fontWeight: 500,
    letterSpacing: '-0.03em',
    lineHeight: 1.15,
  },
  '& em': {
    display: 'inline-block',
    marginTop: 18,
    padding: '9px 18px',
    borderRadius: 8,
    background: SETUP.button,
    color: 'var(--word)',
    fontStyle: 'normal',
    fontSize: 13,
    fontWeight: 500,
  },
  '[data-large] &': { flex: 1, minWidth: 0, alignSelf: 'center', padding: '0 34px' },
  '[data-large] & b': { fontSize: 32 },
  '[data-large] & em': { marginTop: 24 },
  [PHONE]: {
    '[data-side] &': { padding: '15px 20px 17px' },
    '[data-side] & b': { fontSize: 18 },
    '[data-side] & em': { display: 'none' },
    '[data-large] &': { flex: 'none', alignSelf: 'auto', padding: '20px 22px 24px' },
    '[data-large] & b': { fontSize: 24 },
    '[data-large] & em': { marginTop: 14 },
  },
});

/** On the picture, in the corner, and clear of the words under it. */
export const Corner = styled('div')({
  position: 'absolute',
  top: 74,
  right: 24,
  [PHONE]: {
    '[data-side] &': { top: PHONE_BAR + 10, left: 10, right: 'auto' },
    '& button': {
      width: 44,
      height: 44,
      padding: 0,
      justifyContent: 'center',
      gap: 0,
      fontSize: 0,
    },
  },
});
