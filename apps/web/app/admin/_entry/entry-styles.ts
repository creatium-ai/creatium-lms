'use client';

import { styled, type CSSObject } from '@mui/material/styles';
import { Button } from '@open-lms/maker-ui';
import { INK, SOFT } from '../_look/words';
import { ShellLink } from '../_ui/parts';

const WIDE = '@media (min-width: 860px)';
const PHONE = '@media (max-width: 859.95px)';
/** Room for a finger around small words. It lies over the page and moves nothing. */
export const reach = (block: number): CSSObject => ({
  position: 'relative',
  '&::after': { content: '""', position: 'absolute', inset: `-${block}px -4px` },
});

/** The line under a word that is a link but not the next thing to do. */
export const QUIET_LINE: CSSObject = {
  textUnderlineOffset: 4,
  textDecorationColor: 'color-mix(in srgb, currentColor 40%, transparent)',
};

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
  padding: '120px 14px 14px',
  background: maker.surface.page,
  color: INK,
  '&:focus': { outline: 'none' },
  '&::before': {
    content: '""',
    position: 'absolute',
    zIndex: -1,
    inset: '0 0 auto',
    // Tall enough to run on behind the card, which is what makes its glass show.
    height: 'min(74dvh, 640px)',
    background: `var(--entry-photo) 74% 50% / cover no-repeat`,
    maskImage: 'linear-gradient(#000 78%, transparent)',
  },
  [WIDE]: {
    alignItems: 'center',
    padding: '40px clamp(24px, 6vw, 120px)',
    '&::before': { height: '100%', maskImage: FADE, backgroundPosition: '70% 50%' },
  },
}));

export const OnWide = styled('span')({ [PHONE]: { display: 'none' } });

export const OnPhone = styled('span')({ display: 'none', [PHONE]: { display: 'inline' } });

const FIELDS: CSSObject = {
  '& input': { fontSize: 16, fontWeight: 450, color: INK },
  '& label': { color: INK, fontSize: 14, lineHeight: 1.3, fontWeight: 500 },
  '& div:has(> label)': { gap: 5 },
  '& button': { letterSpacing: 0 },
};

export const Card = styled('section')(({ theme }) => {
  const { maker, typography } = theme;
  return {
    display: 'grid',
    gap: 18,
    width: '100%',
    maxWidth: 480,
    marginInline: 'auto',
    boxSizing: 'border-box',
    padding: '30px 26px 24px',
    borderRadius: 28,
    border: `1px solid color-mix(in srgb, ${maker.scale.paper.white} 80%, transparent)`,
    background: `linear-gradient(145deg, color-mix(in srgb, ${maker.scale.paper.white} 86%, transparent), color-mix(in srgb, ${maker.scale.paper.white} 61%, transparent))`,
    backdropFilter: 'blur(26px) saturate(1.35)',
    '& form': { display: 'grid', gap: 20 },
    '& form[hidden]': { display: 'none' },
    ...FIELDS,
    '& [data-field-frame]': {
      padding: '0 17px',
      borderRadius: 12,
      '&:not(:hover, :focus-within, [data-invalid="true"])': {
        boxShadow: `inset 0 0 0 1px ${maker.border.input}`,
      },
    },
    '& p': { ...typography.bodySm, margin: 0, color: SOFT },
    // What is wrong with a field, as on every other page.
    '& p[id$="-error"]': { ...typography.caption, color: maker.input.color.messageError },
    '& button[data-variant="primary"]': { color: maker.scale.paper.white },
    // What is said under a field.
    '& p[id$="-hint"]': { marginTop: 2, fontSize: 14, lineHeight: 1.5, fontWeight: 450 },
    [WIDE]: { maxWidth: 410, margin: 0, padding: 36 },
    // A small phone: less air, so the button stays in view.
    '@media (max-width: 859.95px) and (max-height: 720px)': {
      gap: 12,
      padding: '18px 20px 12px',
      '& form': { display: 'grid', gap: 11 },
      '& [data-field-frame]': { height: 44 },
    },
  };
});

export const Logo = styled('div')(({ theme: { maker } }) => ({
  fontSize: 20,
  lineHeight: '31px',
  fontWeight: 600,
  letterSpacing: '-0.02em',
  color: maker.surface.action,
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: 9,
  // The name stays beside the book, and wraps there.
  '&:has(> svg)': { flexWrap: 'nowrap' },
  '& > svg + span': { marginBlock: -2.5 },
  overflowWrap: 'anywhere',
  '& img': { display: 'block', height: 24, maxWidth: 200, objectFit: 'contain' },
}));

export const Head = styled('div')({
  display: 'grid',
  gap: 6,
  marginTop: 4,
  '@media (max-width: 859.95px) and (max-height: 720px)': { marginTop: 0 },
});

export const Title = styled('h1')(({ theme }) => ({
  ...theme.typography.pageTitle,
  margin: 0,
  fontSize: 36,
  lineHeight: 1.12,
  letterSpacing: '-0.03em',
  color: theme.maker.surface.action,
  textWrap: 'balance',
  '&:focus': { outline: 'none' },
  [PHONE]: { fontSize: 28 },
}));

export const Lead = styled('p')({ textWrap: 'balance' });

export const Or = styled('div')(({ theme: { maker } }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: 16,
  fontSize: 14,
  color: SOFT,
  '&::before, &::after': { content: '""', flex: 1, height: 1, background: maker.border.default },
}));

export const Ways = styled('div')({
  display: 'grid',
  gap: 8,
  // Two side by side, unless the phone is too narrow for "Company SSO" in half of it.
  '&[data-short]': { gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))' },
});

export const NamedProvider = styled(Button)(({ theme: { maker, typography } }) => ({
  height: 'auto',
  minHeight: maker.controlHeight.lg,
  paddingBlock: maker.space.xs,
  whiteSpace: 'normal',
  overflowWrap: 'anywhere',
  lineHeight: typography.bodySm.lineHeight,
  '& > svg': { flex: 'none' },
}));

/** By Google's own rules for a button on a light page: its colors, its mark and its words. */
export const GoogleButton = styled('button')(({ theme: { maker, typography } }) => ({
  ...typography.buttonLg,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 10,
  width: '100%',
  minHeight: maker.controlHeight.lg,
  padding: '0 12px',
  borderRadius: 10,
  border: '1px solid #747775',
  background: '#ffffff',
  color: '#1f1f1f',
  fontWeight: 500,
  cursor: 'pointer',
  '& svg': { flex: 'none' },
  '&:hover': { background: '#f7f8f8' },
  '&:focus-visible': { outline: `2px solid ${maker.border.focused}`, outlineOffset: 2 },
}));

/** One link that looks like the main button, as wide as the card. */
export const OneLink = styled('div')({ display: 'grid' });

export const Foot = styled('p')({ textAlign: 'center' });

export const FootLink = styled(ShellLink)(({ theme: { maker } }) => ({
  ...reach(6),
  display: 'inline-block',
  paddingBlock: 6,
  color: maker.text.link,
  textDecoration: 'underline',
  textUnderlineOffset: 3,
  '&:focus-visible': { outline: `2px solid ${maker.border.focused}`, outlineOffset: 2 },
}));
