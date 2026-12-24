'use client';

import { styled } from '@mui/material/styles';

const WARM = (color: string): string => `color-mix(in srgb, ${color} 62%, transparent)`;

export const Hero = styled('section')(({ theme }) => ({
  position: 'relative',
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 11fr) minmax(0, 9fr)',
  minHeight: 300,
  overflow: 'hidden',
  borderRadius: 28,
  background: `linear-gradient(${WARM(theme.maker.scale.gold['100'])}, ${WARM(theme.maker.scale.gold['100'])}), ${theme.maker.surface.card}`,
  [theme.breakpoints.down('md')]: { gridTemplateColumns: 'minmax(0, 1fr)', minHeight: 0 },
}));

/** The picture runs under the words' end and fades into the card, so no edge cuts it in two. */
export const Picture = styled('img')(({ theme }) => ({
  position: 'absolute',
  insetBlock: 0,
  right: 0,
  width: '56%',
  height: '100%',
  objectFit: 'cover',
  maskImage: 'linear-gradient(90deg, transparent, #000 38%)',
  [theme.breakpoints.down('md')]: {
    position: 'static',
    width: '100%',
    height: 'clamp(150px, 42vw, 260px)',
    maskImage: 'linear-gradient(#000 56%, transparent)',
  },
}));

export const About = styled('div')(({ theme }) => ({
  position: 'relative',
  gridColumn: 1,
  display: 'grid',
  alignContent: 'center',
  justifyItems: 'start',
  gap: 12,
  minWidth: 0,
  padding: '32px 0 32px 36px',
  overflowWrap: 'anywhere',
  [theme.breakpoints.down('md')]: { gap: 10, padding: '4px 20px 22px' },
}));

export const Tags = styled('div')({ display: 'flex', flexWrap: 'wrap', gap: 8 });

export const Name = styled('h1')(({ theme }) => ({
  ...theme.typography.pageTitle,
  margin: 0,
  color: theme.maker.scale.teal['700'],
  textWrap: 'balance',
  [theme.breakpoints.down('md')]: { fontSize: 24, lineHeight: 1.2 },
}));

export const Text = styled('p')(({ theme }) => ({
  ...theme.typography.body,
  margin: 0,
  maxWidth: '52ch',
  color: theme.maker.text.secondary,
  whiteSpace: 'pre-line',
}));

export const Facts = styled('dl')(({ theme }) => ({
  ...theme.typography.bodySm,
  display: 'flex',
  flexWrap: 'wrap',
  gap: '6px 22px',
  margin: '2px 0 0',
  '& > div': { display: 'flex', gap: 6 },
  '& dt': { color: theme.maker.text.secondary },
  '& dd': { margin: 0, color: theme.maker.text.primary, fontWeight: 600 },
}));

export const Actions = styled('div')({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: '8px 14px',
  marginTop: 8,
});
