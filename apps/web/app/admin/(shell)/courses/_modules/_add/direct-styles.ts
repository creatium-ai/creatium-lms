'use client';
import { styled } from '@mui/material/styles';

export const Paste = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'minmax(0,1fr) auto',
  gap: theme.maker.space.sm,
  alignItems: 'start',
  '& button': {
    borderRadius: theme.maker.corner.controlMd,
    paddingInline: theme.maker.controlPaddingX.md + theme.maker.space.xxs,
    minHeight: theme.maker.controlHeight.md,
    marginTop: theme.maker.space.lg,
  },
}));
export const LinkBox = styled('div')(({ theme }) => ({
  position: 'relative',
  minWidth: 0,
  '& > svg': {
    position: 'absolute',
    left: theme.maker.space.md,
    top: theme.maker.controlHeight.md,
    zIndex: 1,
    pointerEvents: 'none',
    color: theme.maker.text.secondary,
  },
  '& textarea': { minHeight: 0, paddingLeft: theme.maker.controlHeight.input, resize: 'none' },
}));
export const Entry = styled('div')(({ theme }) => ({
  display: 'grid',
  alignItems: 'start',
  gap: theme.maker.space.lg,
  minWidth: 0,
  '&[data-row]': {
    gridTemplateColumns: 'minmax(160px,30%) minmax(0,1fr)',
    gap: theme.maker.space.sm,
  },
  [theme.breakpoints.down('sm')]: { '&[data-row]': { gridTemplateColumns: '1fr' } },
}));
