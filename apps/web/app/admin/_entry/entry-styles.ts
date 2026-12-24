'use client';

import { styled } from '@mui/material/styles';
import { ShellLink } from '../_ui/parts';

const WIDE = '@media (min-width: 860px)';
const PHONE = '@media (max-width: 859.95px)';
const PHOTO = '/entry/desk.webp';

export const Page = styled('main')(({ theme: { maker } }) => {
  const page = maker.surface.page;
  const veil = (percent: number) => `color-mix(in srgb, ${page} ${percent}%, transparent)`;
  return {
    position: 'relative',
    isolation: 'isolate',
    display: 'flex',
    alignItems: 'flex-end',
    justifyContent: 'center',
    minHeight: '100dvh',
    boxSizing: 'border-box',
    padding: '240px 20px 28px',
    background: page,
    color: maker.text.primary,
    '&:focus': { outline: 'none' },
    '&::before, &::after': {
      content: '""',
      position: 'absolute',
      zIndex: -1,
      insetInline: 0,
      top: 0,
      height: 340,
    },
    '&::before': { background: `url(${PHOTO}) 58% 30% / cover no-repeat` },
    '&[data-admin-login]::before': { content: 'none' },
    [PHONE]: adminPhone(page, veil),
    [WIDE]: {
      alignItems: 'center',
      justifyContent: 'flex-start',
      padding: '40px clamp(20px, 7vw, 100px)',
      '&::before, &::after': { height: '100%' },
      '&::before': { left: 100, backgroundPosition: '70% 0' },
      '&::after': {
        background: `linear-gradient(90deg, ${page} 200px, ${veil(96)} calc(14% + 200px), ${veil(78)} calc(26% + 200px), ${veil(34)} calc(40% + 200px), ${veil(0)} calc(54% + 200px))`,
      },
    },
  };
});

function adminPhone(page: string, veil: (percent: number) => string) {
  return {
    '&::after': {
      background: `linear-gradient(180deg, ${veil(55)}, ${veil(0)} 34%, ${veil(75)} 76%, ${page})`,
    },
    '&[data-admin-login]': {
      alignItems: 'center',
      paddingTop: 'clamp(200px, 30dvh, 280px)',
      '&::after': {
        background: `radial-gradient(ellipse 340px 120px at 48px 20px, ${page}, ${veil(92)} 50%, ${veil(0)}), linear-gradient(180deg, ${veil(0)} 34%, ${veil(75)} 72%, ${page})`,
      },
    },
  } as const;
}

export const OnWide = styled('span')({ [PHONE]: { display: 'none' } });

export const OnPhone = styled('span')({ display: 'none', [PHONE]: { display: 'inline' } });

export const Column = styled('div')({
  width: '100%',
  maxWidth: 440,
  '[data-admin-login] &': { maxWidth: 400, overflowWrap: 'anywhere' },
});

export const Logo = styled('div')(({ theme: { maker } }) => ({
  position: 'absolute',
  top: 24,
  left: 20,
  fontSize: 22,
  lineHeight: '28px',
  fontWeight: 600,
  letterSpacing: '-0.02em',
  color: maker.scale.teal['700'],
  display: 'flex',
  gap: 8,
  '& img': { display: 'block', height: 28, maxWidth: 220, objectFit: 'contain' },
  '[data-admin-login] &': {
    marginBottom: 24,
    maxWidth: 'calc(100% - 40px)',
    alignItems: 'center',
    '& img': { minWidth: 0, objectPosition: 'left center' },
  },
  [WIDE]: { position: 'static' },
}));

/** Reads as one with the logo, so it only stands beside one. */
export const Product = styled('span')(({ theme: { maker } }) => ({
  fontSize: 22.5,
  fontWeight: 500,
  letterSpacing: '0.01em',
  color: maker.scale.gold['600'],
  [PHONE]: { display: 'none' },
  '[data-admin-login] &': { display: 'block', fontSize: 16, fontWeight: 600 },
}));

export const Title = styled('h1')(({ theme }) => ({
  margin: '0 0 24px',
  fontSize: 34,
  lineHeight: 1.08,
  fontWeight: theme.typography.fontWeightMedium,
  letterSpacing: '-0.045em',
  color: theme.maker.surface.action,
  [WIDE]: { margin: '32px 0 16px', fontSize: 48 },
}));

export const Lead = styled('p')(({ theme: { maker } }) => ({
  margin: '0 0 30px',
  fontSize: 17,
  lineHeight: 1.5,
  color: maker.text.primary,
  [PHONE]: { display: 'none' },
}));

export const LoginTitle = styled('h1')(({ theme }) => ({
  ...theme.typography.sectionTitle,
  color: theme.maker.text.primary,
  margin: 0,
}));

export const Card = styled('section')(({ theme: { maker } }) => {
  const frosted = {
    maxWidth: 400,
    padding: 24,
    boxSizing: 'border-box' as const,
    borderRadius: 16,
    border: `1px solid ${maker.border.default}`,
    background: maker.surface.cardFrost,
    backdropFilter: 'blur(24px)',
  };
  return {
    display: 'grid',
    gap: 16,
    '& form': { display: 'grid', gap: 16 },
    '& input': { fontSize: 16 },
    '& h2, & p': { margin: 0 },
    '& h2': { fontSize: 20, lineHeight: 1.3, fontWeight: 500 },
    '& p': { fontSize: 14, lineHeight: 1.45, color: maker.text.secondary },
    // Sign-up and learner keep their existing flat phone layout.
    [PHONE]: { '& button': { height: 52, paddingInline: 12, borderRadius: 14, fontSize: 16 } },
    [WIDE]: frosted,
    '[data-admin-login] &': {
      ...frosted,
      boxShadow: maker.shadows.overlay,
      gridTemplateColumns: 'minmax(0,1fr)',
      '& form[method="post"]': { gap: 20 },
    },
  };
});

export const Or = styled('div')(({ theme: { maker } }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: 16,
  fontSize: 14,
  color: maker.text.secondary,
  '&::before, &::after': { content: '""', flex: 1, height: 1, background: maker.border.default },
}));

export const Ways = styled('div')({
  display: 'grid',
  gap: 8,
  // Two side by side, unless the phone is too narrow for "Company SSO" in half of it.
  '&[data-short]': { gridTemplateColumns: 'repeat(auto-fit, minmax(162px, 1fr))' },
});

export const Foot = styled('p')({ textAlign: 'center' });

export const FootLink = styled(ShellLink)(({ theme: { maker } }) => ({
  display: 'inline-block',
  paddingBlock: 6,
  color: maker.text.link,
  textDecoration: 'underline',
  textUnderlineOffset: 3,
  '&:focus-visible': { outline: `2px solid ${maker.border.focused}`, outlineOffset: 2 },
}));
