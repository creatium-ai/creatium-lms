'use client';

import { styled } from '@mui/material/styles';
import { GROUND_SIZE } from '../../admin/_look/ground';
import makerGround from '../../admin/_ui/maker-ground.webp';
import { ShellLink } from '../../admin/_ui/parts';

/** A page of its own, on the admin's one warm picture. */
export const Page = styled('main')(({ theme: { maker, breakpoints } }) => ({
  position: 'relative',
  boxSizing: 'border-box',
  minHeight: '100dvh',
  padding: '40px 32px 64px',
  background: `${maker.surface.page} url(${makerGround.src}) center top / ${GROUND_SIZE}`,
  color: maker.text.primary,
  overflowWrap: 'anywhere',
  [breakpoints.down('sm')]: { padding: '24px 16px 40px' },
}));

export const Column = styled('div')(({ theme: { breakpoints } }) => ({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr)',
  gap: 28,
  width: '100%',
  maxWidth: 720,
  margin: '0 auto',
  [breakpoints.down('sm')]: { gap: 20 },
}));

export const Back = styled('a')(({ theme }) => ({
  ...theme.typography.buttonMd,
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  width: 'fit-content',
  minHeight: 44,
  color: theme.maker.text.link,
  textDecoration: 'none',
  '&:hover': { textDecoration: 'underline' },
  '&:focus-visible': { outline: `2px solid ${theme.maker.border.focused}`, outlineOffset: 2 },
}));

/** The one thing to do on the list, as a link that looks like the main button. */
export const New = styled(ShellLink)(({ theme }) => ({
  ...theme.typography.buttonMd,
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  minHeight: 44,
  padding: '0 20px',
  borderRadius: theme.maker.corner.controlLg,
  background: theme.maker.scale.teal['700'],
  color: theme.maker.text.onAction,
  textDecoration: 'none',
  '&:hover': { background: theme.maker.scale.teal['800'] },
  '&:focus-visible': { outline: `2px solid ${theme.maker.border.focused}`, outlineOffset: 2 },
}));

export const Card = styled('div')(({ theme: { maker, breakpoints } }) => ({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr)',
  gap: 24,
  padding: 28,
  background: maker.surface.card,
  border: `1px solid ${maker.additive.card.edge}`,
  borderRadius: maker.additive.card.corner,
  '& input': { fontSize: 16 },
  [breakpoints.down('sm')]: { padding: 18, gap: 20 },
}));

export const Group = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: 10,
  minWidth: 0,
  '& > span:first-of-type': { ...theme.typography.label, color: theme.maker.text.primary },
}));

export const Logo = styled('div')({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: 14,
});

/** On the menu's own color, as people will see the logo. */
export const Thumb = styled('i')(({ theme }) => ({
  ...theme.typography.bodySm,
  boxSizing: 'border-box',
  display: 'grid',
  gridTemplate: '100% / 100%',
  placeItems: 'center',
  width: 104,
  height: 62,
  overflow: 'hidden',
  borderRadius: theme.maker.corner.controlMd,
  fontStyle: 'normal',
  color: theme.maker.text.secondary,
  '& > img': { width: '76%', height: '70%', objectFit: 'contain' },
  '&[data-empty]': { border: `1.5px dashed ${theme.maker.border.bold}` },
  '&[data-over="true"]': { outline: `2px dashed ${theme.maker.border.focused}`, outlineOffset: 4 },
}));
