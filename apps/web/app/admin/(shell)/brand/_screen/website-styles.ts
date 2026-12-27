'use client';

import { styled } from '@mui/material/styles';

export const Panel = styled('details')(({ theme }) => ({
  ...theme.typography.body,
  color: theme.maker.text.primary,
  background: theme.palette.background.paper,
  border: '1px solid ' + theme.maker.border.input,
  borderRadius: theme.maker.corner.controlLg,
  padding: '0 18px',
  minWidth: 0,
  '& summary': {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    cursor: 'pointer',
    padding: '15px 0',
    fontWeight: 600,
    listStyle: 'none',
  },
  '& summary::-webkit-details-marker': { display: 'none' },
  '& summary svg': { flexShrink: 0, width: 20, height: 20 },
  '&[open] summary svg': { transform: 'rotate(180deg)' },
  '&[open]': { paddingBottom: 18 },
  '& p': { margin: 0 },
}));

export const Row = styled('div')({
  display: 'flex',
  alignItems: 'center',
  flexWrap: 'wrap',
  gap: 10,
});

export const Choices = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: 10,
  gridTemplateColumns: 'repeat(auto-fit,minmax(min(115px, 100%),1fr))',
  '& button': {
    display: 'grid',
    placeItems: 'center',
    gap: 6,
    cursor: 'pointer',
    padding: 6,
    background: 'transparent',
    border: '1px solid ' + theme.maker.border.input,
    borderRadius: theme.maker.corner.controlLg,
    color: 'inherit',
    font: 'inherit',
  },
  '& button[aria-pressed="true"], & button:focus-visible': {
    outline: '2px solid ' + theme.maker.border.focused,
    outlineOffset: 1,
  },
  '& button:hover': { borderColor: theme.maker.border.focused },
  '& button:disabled, & button[aria-disabled="true"]': { cursor: 'default', opacity: 0.65 },
  '& img, & i': {
    display: 'block',
    width: '100%',
    height: 84,
    borderRadius: 6,
    objectFit: 'cover',
  },
  '& img[data-logo]': { objectFit: 'contain', background: theme.maker.rail.bg },
  '& img[data-on-light]': { background: theme.maker.additive.shell.onRail },
  '& i': {
    forcedColorAdjust: 'none',
    height: 34,
    boxShadow: 'inset 0 0 0 1px ' + theme.maker.border.input,
  },
}));

export const Rows = styled('div')({ display: 'grid', gap: 18, minWidth: 0 });
