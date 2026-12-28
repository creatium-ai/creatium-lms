'use client';

import { styled } from '@mui/material/styles';
import { PageStack } from '../../../_ui/parts';

const WIDE = '@media (min-width: 1200px)';
const PHONE = '@media (max-width: 700px)';

export const Column = styled(PageStack)(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  gap: 0,
  width: '100%',
  maxWidth: 720,
  [WIDE]: { maxWidth: 'none' },
  margin: '0 auto',
  '& button': { minHeight: theme.maker.controlHeight.input },
  '& button[data-variant]:not(:disabled)': { backgroundImage: 'none', boxShadow: 'none' },
  '& button[data-variant="secondary"]:not(:hover)': {
    backgroundColor: theme.maker.input.color.fillFocus,
    borderColor: theme.maker.border.default,
    color: theme.maker.rail.bg,
  },
  '& button[data-variant="primary"]:not(:disabled):not(:hover)': {
    backgroundColor: theme.maker.rail.bg,
  },

  '& button[data-variant]': {
    paddingInline: theme.maker.space.md + theme.maker.focusRing.width,
    fontSize: theme.typography.bodySm.fontSize,
  },
  '@media (max-width: 359.95px)': {
    '& button[data-variant]': { paddingInline: theme.maker.space.xs },
  },
}));

export const Columns = styled('div')({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr)',
  alignItems: 'start',
  gap: 'inherit',
  [WIDE]: { gridTemplateColumns: '432px minmax(0, 1fr)' },
});

export const Groups = styled('div')(({ theme }) => {
  const { space, focusRing, rail } = theme.maker;
  const inset = focusRing.width;
  return {
    display: 'grid',
    gridTemplateColumns: 'minmax(0,1fr)',
    gap: space.lg,
    [PHONE]: { gap: space.md },
    '& > section': {
      background: theme.maker.input.color.fillFocus,
      boxShadow: 'none',
      borderColor: theme.maker.border.default,
      paddingBlock: space.xl - inset,
      paddingInline: space.xl,
      borderRadius: space.lg - inset,
      [PHONE]: {
        paddingBlock: space.lg - inset,
        paddingInline: space.md + space.xxs,
        borderRadius: space.md + inset,
      },
      '& h2': { ...theme.typography.cardTitle, lineHeight: 1.5, color: rail.bg },
      '& h2 + p': { marginTop: 0, lineHeight: 1.5, fontWeight: 400 },
      '& > div + div': { marginTop: space.md - inset },
      '&:has([role="radiogroup"]) > div + div': { marginTop: space.md },
      '&:has(label > svg) > div + div, &:has([data-kind="background"]) > div + div': {
        marginTop: space.md + inset,
      },
    },
  };
});

export const PictureRow = styled('div')(({ theme }) => ({
  ...theme.typography.body,
  display: 'grid',
  gridTemplateColumns: 'auto minmax(0,1fr) auto',
  alignItems: 'center',
  gap: theme.maker.space.md,
  minWidth: 0,
  color: theme.maker.text.primary,
  '& + &': {
    marginTop: theme.maker.space.md,
    paddingTop: theme.maker.space.md,
    borderTop: `1px solid ${theme.maker.border.default}`,
  },
  '&[data-over="true"]': {
    outline: `2px dashed ${theme.maker.border.focused}`,
    outlineOffset: 6,
    background: theme.maker.input.color.dragoverFill,
  },
  '@media (max-width: 369.95px)': { gap: theme.maker.space.xs, ...theme.typography.bodySm },
}));

export const Buttons = styled('div')(({ theme }) => ({
  display: 'flex',
  flexDirection: 'row-reverse',
  gap: theme.maker.space.xxs,
  // Room for the name of the row on one line.
  '&& button[data-variant="tertiary"]': { paddingInline: theme.maker.space.xs },
  [PHONE]: { flexDirection: 'column', gap: 0 },
  '@media (max-width: 359.95px)': { '& button': { paddingInline: theme.maker.space.xs } },
}));

export const Thumb = styled('i')(({ theme }) => ({
  display: 'grid',
  gridTemplate: '100% / 100%',
  placeItems: 'center',
  width: 104,
  height: 62,
  overflow: 'hidden',
  borderRadius: theme.maker.corner.controlLg,
  background: theme.maker.surface.inset,
  '& > img': { width: '100%', height: '100%', objectFit: 'cover' },
  '&[data-kind="logo"]': { background: theme.maker.rail.bg },
  '&[data-on-light]': {
    background: theme.maker.additive.shell.onRail,
    border: `1px solid ${theme.maker.border.default}`,
  },
  '&[data-kind="logo"] > img': { width: '76%', height: '70%', objectFit: 'contain' },
  '&[data-kind="icon"] > img': { width: 32, height: 32, objectFit: 'contain' },
  '&[data-original] > img': {
    width: theme.maker.controlHeight.lg,
    height: theme.maker.controlHeight.lg,
  },
  [PHONE]: { width: 80, height: 52 },
  '@media (max-width: 359.95px)': { width: 64 },
}));
