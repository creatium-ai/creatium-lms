'use client';

import { styled } from '@mui/material/styles';
import { GROUND_SIZE } from '../_look/ground';
import makerGround from '../_ui/maker-ground.webp';
import { ShellLink } from '../_ui/parts';

export const DESKTOP = '@media (min-width: 860px)';
const PHONE = '@media (max-width: 859.95px) and (min-height: 500px)';
const SIDE = 'max(20px, (100% - 560px) / 2)';

export const Page = styled('div')(({ theme: { maker } }) => ({
  display: 'flex',
  flexDirection: 'column',
  minHeight: '100dvh',
  background: `${maker.surface.page} url(${makerGround.src}) center top / ${GROUND_SIZE}`,
  color: maker.text.primary,
  overflowWrap: 'anywhere',
  '& a:focus-visible, & [role="alert"]:focus': {
    outline: `3px solid ${maker.border.focused}`,
    outlineOffset: 2,
  },
  '@media (prefers-reduced-motion: reduce)': {
    '&& *, && *::before, && *::after': { animation: 'none', transition: 'none' },
  },
  // On a short screen let the whole page scroll instead of pinning the buttons.
  [PHONE]: { height: '100dvh' },
  [DESKTOP]: { gap: 26 },
}));

export const Top = styled('header')({
  display: 'grid',
  gap: 26,
  padding: `22px ${SIDE} 0`,
  // The steps then stand right above the question, and share the middle of the page with it.
  [DESKTOP]: { display: 'contents' },
});

export const Bar = styled('div')({
  display: 'flex',
  justifyContent: 'center',
  [DESKTOP]: { paddingTop: 34 },
});

export const Product = styled('span')(({ theme }) => ({
  fontSize: 19,
  fontWeight: 700,
  letterSpacing: '-0.02em',
  color: theme.maker.scale.teal['700'],
  '& img': { display: 'block', height: 24, maxWidth: 200, objectFit: 'contain' },
}));

export const Form = styled('form')({
  display: 'flex',
  flexDirection: 'column',
  flex: '1 0 auto',
  width: '100%',
  minHeight: 0,
  [PHONE]: { flex: 1 },
  [DESKTOP]: {
    flex: 'none',
    maxWidth: 724,
    margin: '0 auto auto',
    padding: '0 32px 48px',
    '&:not([data-step="content"])': { maxWidth: 624 },
  },
});

export const Main = styled('main')({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr)',
  alignContent: 'start',
  gap: 24,
  flex: 1,
  padding: `22px ${SIDE} 24px`,
  [PHONE]: { overflowY: 'auto', minHeight: 0 },
  [DESKTOP]: { flex: 'none', padding: 0, gap: 28 },
});

export const Title = styled('h1')(({ theme }) => ({
  ...theme.typography.pageTitle,
  margin: 0,
  fontSize: 24,
  textAlign: 'center',
  textWrap: 'balance',
  color: theme.maker.scale.teal['700'],
  '&:focus': { outline: 'none' },
  [DESKTOP]: { fontSize: 32 },
}));

export const Field = styled('div')({ minWidth: 0, '& input': { fontSize: 16 } });

export const Lead = styled('p')(({ theme }) => ({
  ...theme.typography.body,
  color: theme.maker.text.secondary,
  margin: '0 auto',
  maxWidth: 560,
  textAlign: 'center',
}));

export const Footer = styled('footer')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
  gap: theme.maker.space.sm,
  padding: `14px ${SIDE} max(20px, env(safe-area-inset-bottom))`,
  '& > button': { minHeight: 46 },
  [DESKTOP]: {
    display: 'flex',
    justifyContent: 'space-between',
    padding: '30px 0 0',
  },
}));

const Action = styled(ShellLink)(({ theme }) => ({
  ...theme.typography.buttonMd,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  minHeight: 46,
  paddingInline: 24,
  borderRadius: 999,
  textDecoration: 'none',
}));

export const Back = styled(Action)(({ theme: { maker } }) => ({
  background: maker.surface.overlay,
  border: `1px solid ${maker.border.default}`,
  color: maker.scale.teal['700'],
  '&:hover': { background: maker.surface.inset },
  '&[aria-disabled]': { opacity: 0.6, cursor: 'default' },
}));

export const Reload = styled('a')(({ theme }) => ({
  ...theme.typography.buttonMd,
  display: 'flex',
  alignItems: 'center',
  width: 'fit-content',
  minHeight: 44,
  color: theme.maker.text.link,
}));

export const Ready = styled('main')({
  display: 'grid',
  alignContent: 'center',
  justifyItems: 'center',
  gap: 16,
  flex: '1 0 auto',
  marginInline: 'auto',
  width: 'min(600px, 100%)',
  padding: '32px 20px',
  textAlign: 'center',
});

export const Tasks = styled('ul')(({ theme: { maker } }) => ({
  display: 'grid',
  width: '100%',
  margin: 0,
  padding: '0 20px',
  textAlign: 'start',
  background: maker.surface.card,
  border: `1px solid ${maker.border.default}`,
  borderRadius: 22,
  '& li': {
    display: 'grid',
    justifyItems: 'start',
    paddingBlock: maker.space.md,
    '&:has(a)': { paddingBottom: 4 },
  },
  '& li + li': { borderTop: `1px solid ${maker.border.default}` },
}));

export const Home = styled(Action)(({ theme: { maker } }) => ({
  width: 'min(360px, 100%)',
  background: maker.surface.action,
  color: maker.text.onAction,
  '&:hover': { background: maker.surface.actionHover },
}));
