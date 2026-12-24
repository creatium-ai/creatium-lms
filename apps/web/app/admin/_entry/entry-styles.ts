'use client';

import { styled } from '@mui/material/styles';
import { ShellLink } from '../_ui/parts';

const WIDE = '@media (min-width: 860px)';
const PHONE = '@media (max-width: 859.95px)';
const PHOTO = '/entry/team.webp';
/** From the white page on the left into the warm photo on the right, with no visible edge. */
const FADE =
  'linear-gradient(90deg, #0000001f, #0000003d 16%, #00000066 28%, #0000009e 42%, #000000d6 54%, #000 66%)';

/** The photo fills the page. On a phone it stands above the card and fades into the page. */
export const Page = styled('main')(({ theme: { maker } }) => ({
  position: 'relative',
  isolation: 'isolate',
  display: 'flex',
  alignItems: 'flex-end',
  minHeight: '100dvh',
  boxSizing: 'border-box',
  padding: '260px 14px 14px',
  background: maker.surface.page,
  color: maker.text.primary,
  '&:focus': { outline: 'none' },
  '&::before': {
    content: '""',
    position: 'absolute',
    zIndex: -1,
    inset: '0 0 auto',
    height: 'min(52dvh, 460px)',
    background: `url(${PHOTO}) 78% 50% / cover no-repeat`,
    maskImage: 'linear-gradient(#000 70%, transparent)',
  },
  '@media (max-width: 859.95px) and (max-height: 619.95px)': { paddingTop: 120 },
  [WIDE]: {
    alignItems: 'center',
    padding: '40px clamp(24px, 6vw, 120px)',
    '&::before': { height: '100%', maskImage: FADE, backgroundPosition: '70% 50%' },
  },
}));

export const OnWide = styled('span')({ [PHONE]: { display: 'none' } });

export const OnPhone = styled('span')({ display: 'none', [PHONE]: { display: 'inline' } });

export const Card = styled('section')(({ theme }) => {
  const { maker, typography } = theme;
  return {
    display: 'grid',
    gap: 18,
    width: '100%',
    maxWidth: 480,
    marginInline: 'auto',
    boxSizing: 'border-box',
    padding: '26px 22px',
    borderRadius: 28,
    border: `1px solid color-mix(in srgb, ${maker.scale.paper.white} 80%, transparent)`,
    background: `linear-gradient(145deg, color-mix(in srgb, ${maker.scale.paper.white} 72%, transparent), color-mix(in srgb, ${maker.scale.paper.white} 40%, transparent))`,
    backdropFilter: 'blur(26px) saturate(1.35)',
    '& form': { display: 'grid', gap: 16 },
    '& input': { fontSize: 16 },
    '& p': { ...typography.bodySm, margin: 0, color: maker.text.secondary },
    [WIDE]: { maxWidth: 410, margin: 0, padding: 36 },
  };
});

export const Logo = styled('div')(({ theme: { maker } }) => ({
  fontSize: 20,
  lineHeight: '26px',
  fontWeight: 600,
  letterSpacing: '-0.02em',
  color: maker.scale.teal['700'],
  display: 'flex',
  flexWrap: 'wrap',
  gap: 8,
  overflowWrap: 'anywhere',
  '& img': { display: 'block', height: 24, maxWidth: 200, objectFit: 'contain' },
}));

export const Head = styled('div')({ display: 'grid', gap: 6, marginTop: 4 });

export const Title = styled('h1')(({ theme }) => ({
  ...theme.typography.pageTitle,
  margin: 0,
  color: theme.maker.scale.teal['700'],
  textWrap: 'balance',
  [PHONE]: { fontSize: 25 },
}));

export const Lead = styled('p')({});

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
  '&[data-short]': { gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))' },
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
