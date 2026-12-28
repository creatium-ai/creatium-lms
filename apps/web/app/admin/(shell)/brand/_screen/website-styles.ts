'use client';

import { styled } from '@mui/material/styles';
import { Dialog } from '@open-lms/maker-ui';

export const Form = styled('form')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'minmax(0,1fr) auto',
  gap: theme.maker.corner.controlMd,
  '@media (max-width: 700px)': { gridTemplateColumns: 'minmax(0,1fr)' },
}));
export const Result = styled('div')(({ theme }) => ({
  ...theme.typography.body,
  display: 'grid',
  gridTemplateColumns: 'minmax(0,1fr) auto',
  alignItems: 'center',
  overflowWrap: 'anywhere',
  gap: theme.maker.space.md,
}));
export const Detail = styled('div')(({ theme }) => ({
  ...theme.typography.bodySm,
  color: theme.maker.text.secondary,
}));

export const Picker = styled(Dialog)(({ theme }) => {
  const { space, controlHeight } = theme.maker;
  return {
    '&&': {
      width: 'min(640px, 100%)',
      paddingInline: space.xl,
      paddingBlock: space.lg + space.xxs,
      borderRadius: space.md + space.xxs,
      overflowWrap: 'anywhere',
      background: theme.maker.input.color.fillFocus,
      boxShadow: 'none',
      '& [data-overlay="title"]': { fontSize: space.md + space.xxs, color: theme.maker.rail.bg },
      '& [data-overlay="about"]': { ...theme.typography.bodySm },
      '& [data-overlay="foot"]': { justifyContent: 'space-between' },
      '& [data-overlay="foot"] button': { minHeight: controlHeight.input },
      [theme.breakpoints.down('sm')]: {
        placeSelf: 'center',
        width: `calc(100% - ${space.xl}px)`,
        maxHeight: `calc(100dvh - ${space.xl}px)`,
        paddingInline: space.md + space.xxs,
        paddingBlock: space.lg - space.xxs / 2,
        '& [data-overlay="foot"]': { flexDirection: 'row', flexWrap: 'wrap' },
        '& [data-overlay="foot"] > button': {
          width: 'auto',
          flex: '1 1 auto',
          paddingInline: space.xs,
        },
      },
    },
  };
});

export const Gallery = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'repeat(3,minmax(0,1fr))',
  gap: theme.maker.space.md - theme.maker.space.xxs / 2,
  padding: theme.maker.space.xs,
  [theme.breakpoints.down('sm')]: { gridTemplateColumns: 'repeat(2,minmax(0,1fr))' },
  '& label': {
    position: 'relative',
    cursor: 'pointer',
    borderRadius: theme.maker.corner.controlLg,
  },
  '& input': {
    position: 'absolute',
    inset: 0,
    width: '100%',
    height: '100%',
    margin: 0,
    opacity: 0,
    cursor: 'inherit',
  },
  '& img': {
    display: 'block',
    width: '100%',
    aspectRatio: '16 / 10',
    objectFit: 'cover',
    borderRadius: 'inherit',
  },
  '& img[data-logo]': {
    objectFit: 'contain',
    background: theme.maker.rail.bg,
    padding: theme.maker.space.sm,
  },
  '& img[data-on-light]': { background: theme.maker.additive.shell.onRail },
  '& :checked + img': { outline: `3px solid ${theme.maker.border.selected}`, outlineOffset: 2 },
  '& :focus-visible + img': { boxShadow: `0 0 0 7px ${theme.maker.border.focused}` },
}));
