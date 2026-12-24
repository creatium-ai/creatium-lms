'use client';

import { styled, type CSSObject, type Theme } from '@mui/material/styles';
import { GROUND_SIZE } from '../_look/ground';
import { INK, SETUP, SOFT } from '../_look/words';
import makerGround from '../_ui/maker-ground.webp';

export const PHONE = '@media (max-width: 859.95px)';
/** The sheet and the buttons under it share one width. */
const SHEET = 890;
/** Between the words at the top and what is asked. */
const APART = 'clamp(20px, 4dvh, 34px)';
const ONE_COLUMN = 'minmax(0, 1fr)';

/** Clear glass: the paper behind it shows through, and words still read well. */
export const glass = ({ maker: { scale } }: Theme): CSSObject => ({
  border: `1px solid ${SETUP.glassLine}`,
  background: SETUP.glass,
  backdropFilter: 'blur(14px) saturate(1.3)',
  boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${scale.paper.white} 75%, transparent)`,
});

export const Page = styled('div')(({ theme: { maker } }) => ({
  minHeight: '100dvh',
  background: `${maker.surface.page} url(${makerGround.src}) center top / ${GROUND_SIZE}`,
  color: INK,
  overflowWrap: 'anywhere',
  fontSize: 14,
  lineHeight: 1.55,
  fontWeight: 400,
  [PHONE]: { fontSize: 13.5 },
  '& input': { fontSize: 16 },
  '& a:focus-visible': { outline: `3px solid ${maker.border.focused}`, outlineOffset: 2 },
  '@media (prefers-reduced-motion: reduce)': {
    '&& *, && *::before, && *::after': { animation: 'none', transition: 'none' },
  },
}));

export const Form = styled('form')({
  display: 'flex',
  flexDirection: 'column',
  minHeight: '100dvh',
  minWidth: 0,
});

/** The buttons around the steps: the same words, a little smaller than on a page. */
const buttonOf = ({ maker }: Theme): CSSObject => ({
  fontSize: 13.5,
  letterSpacing: 0,
  '&:not([type="submit"]):not(:hover)': {
    background: SETUP.button,
    boxShadow: 'none',
    borderColor: SETUP.buttonLine,
    color: maker.surface.action,
  },
  '&[type="submit"]': { color: maker.scale.paper.white },
});

export const Top = styled('header')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr) auto minmax(0, 1fr)',
  alignItems: 'center',
  gap: 12,
  minHeight: 74,
  padding: '0 34px',
  '&& > button': { ...buttonOf(theme), justifySelf: 'end', minHeight: 40, padding: '0 20px' },
  [PHONE]: {
    gridTemplateColumns: 'minmax(0, 1fr) auto',
    minHeight: 62,
    padding: '0 20px',
    '&& > button': { height: 36, minHeight: 36, padding: '0 16px' },
  },
}));

export const Main = styled('main')({
  flex: 1,
  display: 'grid',
  gridTemplateColumns: ONE_COLUMN,
  placeItems: 'center',
  alignContent: 'center',
  padding: 20,
  [PHONE]: { padding: '12px 20px' },
});

/** With a side it has two columns: the question, and what it looks like. */
export const Sheet = styled('div')(({ theme }) => ({
  ...glass(theme),
  display: 'grid',
  boxSizing: 'border-box',
  width: '100%',
  maxWidth: SHEET,
  minHeight: 'clamp(440px, 100dvh - 196px, 560px)',
  borderRadius: 26,
  '&[data-side]': { gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 410px)' },
  [PHONE]: {
    minHeight: 0,
    borderRadius: 24,
    '&[data-side]': { gridTemplateColumns: '100%' },
    // Cards of their own go nearer to the edge than words and fields do.
    '&:not([data-side]) > *': { padding: '32px 20px 20px' },
    '&:not([data-side]) :is(h1, h1 + p)': { padding: '0 6px' },
  },
}));

export const Body = styled('div')({
  display: 'flex',
  flexDirection: 'column',
  minWidth: 0,
  padding: 'clamp(30px, 6dvh, 44px) 44px',
  [PHONE]: { padding: '32px 26px 22px' },
});

export const Title = styled('h1')(({ theme }) => ({
  ...theme.typography.pageTitle,
  margin: 0,
  fontSize: 34,
  lineHeight: 1.1,
  letterSpacing: '-0.04em',
  color: theme.maker.surface.action,
  textWrap: 'balance',
  '&:focus': { outline: 'none' },
  [PHONE]: { fontSize: 25, letterSpacing: '-0.03em' },
}));

/** One line. On a phone it looks like the line on the sign-in card. */
export const Lead = styled('p')({
  margin: '9px 0 0',
  fontSize: 15,
  lineHeight: 1.55,
  color: SOFT,
  [PHONE]: { marginTop: 6, fontSize: 14, lineHeight: 1.45 },
  '@media (max-width: 340px)': { fontSize: 12.5 },
});

export const Gap = styled('div')({
  // The one field that can be here is drawn like the logo box under it.
  '& > div:has(> label)': { gap: 8 },
  '& > div > label': { fontSize: 14, lineHeight: 1.55 },
  '& [data-field-frame]': { height: 46, padding: '0 19px', borderRadius: 15 },
  '& [data-field-frame]:not(:hover, :focus-within, [data-invalid="true"])': {
    boxShadow: `inset 0 0 0 1px ${SETUP.fieldLine}`,
  },
  '& [data-field-frame] input': { fontSize: 14, fontWeight: 400, color: INK },
  display: 'grid',
  gridTemplateColumns: ONE_COLUMN,
  gap: APART,
  marginTop: APART,
  [PHONE]: {
    gap: 30,
    marginTop: 30,
    '& > div > label': { fontSize: 13.5 },
    '& [data-field-frame]': { height: 51, borderRadius: 17 },
    '& [data-field-frame] input': { fontSize: 16 },
  },
});

/** A longer form: the fields keep the size they have in Settings. */
export const Fields = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: ONE_COLUMN,
  gap: theme.maker.space.lg,
  marginTop: APART,
}));

const label = {
  display: 'block',
  marginBottom: 8,
  fontSize: 14,
  lineHeight: 1.55,
  fontWeight: 500,
  [PHONE]: { fontSize: 13.5 },
} as const;
export const Label = styled('span')(label);
/** The same words, naming a field. */
export const FieldLabel = styled('label')(label);

export const Side = styled('div')({
  position: 'relative',
  minWidth: 0,
  minHeight: 0,
  margin: 12,
  borderRadius: 18,
  overflow: 'hidden',
  '& > img': {
    position: 'absolute',
    inset: 0,
    width: '100%',
    height: '100%',
    objectFit: 'cover',
  },
  [PHONE]: { height: 190, margin: '0 14px 14px', '&[data-short]': { height: 160 } },
});

export const Footer = styled('footer')(({ theme }) => ({
  display: 'flex',
  justifyContent: 'space-between',
  boxSizing: 'border-box',
  width: 'calc(100% - 40px)',
  maxWidth: SHEET,
  margin: '0 auto',
  paddingBottom: 'max(22px, env(safe-area-inset-bottom))',
  '&& > button': { ...buttonOf(theme), minHeight: 40, padding: '0 20px' },
  [PHONE]: { gap: 10, '&& > button': { flex: 1, minHeight: 46, fontSize: 14.5 } },
}));

export const Alert = styled('div')({ marginTop: 20, '&:empty': { display: 'none' } });
