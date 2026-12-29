'use client';

import { styled, type Theme } from '@mui/material/styles';

const phone = '@media (max-width: 700px)';

export const paper = (theme: Theme) => ({
  width: 320,
  border: '1px solid #E4DED2',
  borderRadius: '16px',
  background: theme.maker.surface.card,
  boxShadow: '0 18px 50px #10454b24',
  overscrollBehavior: 'contain',
  [phone]: {
    top: 'auto',
    bottom: 'var(--keyboard, 0px)',
    left: 0,
    width: '100%',
    maxWidth: 'none',
    maxHeight: 'calc(var(--available, 100dvh) - 8px)',
    borderRadius: '20px 20px 0 0',
  },
});

export const Switch = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: '1fr 1fr',
  gap: 4,
  background: '#F6F1E7',
  borderRadius: theme.maker.corner.controlMd,
  padding: 4,
  marginBottom: 16,
  '& button': {
    ...theme.typography.bodySm,
    color: theme.maker.text.secondary,
    fontWeight: 500,
    height: 36,
    borderRadius: theme.maker.corner.controlSm,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    background: 'none',
    border: 0,
    cursor: 'pointer',
    position: 'relative',
    '&::before': { content: '""', position: 'absolute', inset: '-4px 0' },
    '&[aria-pressed="true"]': {
      background: theme.maker.surface.card,
      color: theme.maker.rail.bg,
      boxShadow: '0 1px 3px #0002',
    },
  },
  '& i': {
    width: 16,
    height: 16,
    borderRadius: '50%',
    boxShadow: 'inset 0 0 0 1px #0001',
    forcedColorAdjust: 'none',
  },
}));

const sliders = {
  '& [data-shade-area]': { height: 150, borderRadius: 12 },
  '& [data-hue-slider]': { height: 14, margin: '18px 0' },
  '& [data-hue-slider]::before': { content: '""', position: 'absolute', inset: '-15px 0' },
  '& [role="slider"] > span': {
    boxSizing: 'border-box',
    width: 26,
    height: 26,
    border: '3px solid white',
    background: 'transparent',
    boxShadow: '0 0 0 1px #0005',
  },
};

const website = (theme: Theme) => ({
  '& div:has(> [role="radiogroup"])': {
    gap: 10,
    marginTop: 18,
    '& > span': {
      ...theme.typography.bodySm,
      fontWeight: 400,
      lineHeight: 1.5,
      letterSpacing: 0,
      textTransform: 'none',
    },
  },
  '& [role="radiogroup"]': { gap: 10 },
  '& [role="radio"]': {
    width: 32,
    height: 32,
    borderRadius: '50%',
    forcedColorAdjust: 'none',
    position: 'relative',
    '&::before': { content: '""', position: 'absolute', inset: '-6px -5px' },
  },
});

export const Card = styled('div')(({ theme }) => ({
  padding: 20,
  [phone]: { padding: '24px 20px max(28px, env(safe-area-inset-bottom))' },
  ...sliders,
  '& > div:has(> [role="group"]), & [role="group"]': { gap: 0 },
  '& [data-preview-swatch]': { display: 'none' },
  '& div:has(> input)': { gap: 10 },
  '& input': {
    height: 44,
    padding: '0 14px',
    borderRadius: theme.maker.corner.controlMd,
    fontSize: 15,
    '&:not(:focus):not([aria-invalid])': { boxShadow: 'inset 0 0 0 1px #948B78' },
    [phone]: { fontSize: 16 },
  },
  '& button[data-variant]': {
    height: 44,
    fontSize: 14,
    fontWeight: 500,
    borderRadius: theme.maker.corner.controlMd,
  },
  '& button[data-variant="primary"]': {
    background: theme.maker.rail.bg,
    color: theme.maker.scale.paper.white,
    boxShadow: 'none',
    paddingInline: 19,
  },
  '& button:focus-visible': {
    outline: '2px solid ' + theme.maker.border.focused,
    outlineOffset: 2,
  },
  ...website(theme),
  '& [id$="-hex-error"]': { marginTop: 8 },
}));

export const Footer = styled('div')(({ theme }) => ({
  ...theme.typography.caption,
  color: theme.maker.text.secondary,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 8,
  '& span:not(:empty)': { marginTop: 10 },
  '& button[data-variant]': { paddingInline: 4, minWidth: 54, marginBottom: -8 },
  '&[data-colors="true"]': {
    position: 'relative',
    '&& button[data-variant]': {
      position: 'absolute',
      right: 0,
      bottom: 'calc(100% + 31px)',
      margin: 0,
    },
  },
}));
