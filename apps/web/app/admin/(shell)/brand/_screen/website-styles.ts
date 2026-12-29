'use client';

import { styled } from '@mui/material/styles';
import { Dialog } from '@open-lms/maker-ui';

const space = { marginBottom: 52, '@media (max-width: 700px)': { marginBottom: 32 } };
export const Form = styled('form')(({ theme }) => ({
  ...space,
  display: 'grid',
  gridTemplateColumns: 'minmax(0,340px) auto',
  justifyContent: 'start',
  gap: theme.maker.space.sm,
  '& > div': { minWidth: 0 },
  '& [data-field-frame]': {
    '&:not(:focus-within):not(:hover)': { boxShadow: 'inset 0 0 0 1px #948B78' },
    paddingInline: 16,
  },
  '& input': {
    minWidth: 0,
    fontSize: 15,
    fontWeight: 400,
    '&::placeholder': { color: '#6A6E6B', opacity: 1 },
  },
  '& button[data-variant]': { minWidth: 130 },
  '@media (max-width: 359px)': { '& button[data-variant]': { minWidth: 0 } },
}));
const compactStatus = {
  '& [role="status"]:has([data-short]) > :first-of-type': {
    position: 'absolute',
    clipPath: 'inset(50%)',
    width: 1,
    height: 1,
    overflow: 'hidden',
  },
  '& [data-short]::before': { content: 'attr(data-short)' },
};

export const SetupRow = styled('div')(({ theme: { maker, typography } }) => ({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr) auto',
  columnGap: maker.space.sm,
  rowGap: maker.space.xs,
  '& > div:has(> label)': {
    gridColumn: '1 / -1',
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    alignContent: 'start',
    columnGap: maker.space.xs,
  },
  '& label': {
    ...typography.fieldLabel,
    color: maker.input.color.label,
    fontSize: 14,
    lineHeight: 1.55,
  },
  '& [role="status"]': {
    ...typography.fieldHelper,
    color: maker.text.secondary,
    marginInlineStart: 'auto',
    textAlign: 'right',
  },
  '& [role="alert"]': { gridColumn: '1 / -1', color: maker.input.color.messageError },
  '& [role="alert"]:last-child': { marginBottom: -maker.space.xs },
  '@media (max-width: 374px)': compactStatus,
  '@media (max-width: 479px)': { gridTemplateColumns: 'minmax(0, 1fr)' },
}));

// Both labels size the same grid cell, including the spinner while reading.
export const ReadLabel = styled('span')(({ theme }) => ({
  display: 'grid',
  placeItems: 'center',
  '& > span': {
    gridArea: '1 / 1',
    display: 'flex',
    alignItems: 'center',
    gap: theme.maker.space.xs,
  },
  '& > [aria-hidden="true"]': { visibility: 'hidden' },
}));

export const Result = styled('div')(({ theme }) => ({
  ...space,
  ...theme.typography.fieldValue,
  fontWeight: 400,
  lineHeight: 1.5,
  display: 'flex',
  alignItems: 'center',
  gap: '0 12px',
  flexWrap: 'wrap',
  overflowWrap: 'anywhere',
  color: theme.maker.text.secondary,
  '&& button[data-variant]': {
    padding: 0,
    minWidth: 44,
    marginBlock: -11,
    textDecoration: 'underline',
    textUnderlineOffset: 3,
    textDecorationColor: '#10515A55',
    color: theme.maker.scale.teal['600'],
  },
  '& [role="alert"]': { width: '100%' },
}));
export const Detail = styled('div')(({ theme }) => ({
  ...theme.typography.bodySm,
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
