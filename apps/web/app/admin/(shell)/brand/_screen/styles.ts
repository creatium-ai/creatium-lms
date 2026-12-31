'use client';

import { styled } from '@mui/material/styles';
import { PageStack } from '../../../_ui/parts';

const WIDE = '@media (min-width: 1200px)';
const PHONE = '@media (max-width: 700px)';

const wideColumn = { maxWidth: 1056, width: 'calc(100% + 48px)', marginInline: '-32px -16px' };
export const Column = styled(PageStack)(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  gap: 0,
  width: '100%',
  maxWidth: 720,
  margin: '0 auto',
  [WIDE]: wideColumn,
  '& button': { minHeight: theme.maker.controlHeight.input },
  '& button[data-variant]': {
    fontSize: theme.typography.bodySm.fontSize,
    fontWeight: 500,
    letterSpacing: 0,
    paddingInline: 19,
    borderRadius: theme.maker.corner.controlMd,
  },
  '& button[data-variant]:not(:disabled)': { backgroundImage: 'none', boxShadow: 'none' },
  '& button[data-variant="secondary"]:not(:hover)': {
    backgroundColor: theme.maker.surface.card,
    borderColor: '#DDD3C2',
    color: theme.maker.rail.bg,
  },
  '& button[data-variant="primary"]:not(:disabled):not(:hover)': {
    backgroundColor: theme.maker.rail.bg,
    color: theme.maker.scale.paper.white,
  },
  '& button[data-variant="primary"]:disabled': {
    background: '#F0E9DD',
    color: '#6F6A60',
    opacity: 1,
  },
  '@media (max-width: 359.95px)': {
    '& button[data-variant]': { paddingInline: theme.maker.space.xs },
  },
  '& [data-over="true"]': {
    outline: '2px dashed ' + theme.maker.border.focused,
    outlineOffset: 4,
    background: theme.maker.input.color.dragoverFill,
  },
}));

export const Columns = styled('div')({
  display: 'grid',
  gridTemplateColumns: 'minmax(0,1fr)',
  alignItems: 'start',
  gap: 44,
  [WIDE]: { gridTemplateColumns: '400px minmax(0,1fr)', gap: 64 },
});
export const Groups = styled('div')({
  display: 'grid',
  gridTemplateColumns: 'minmax(0,1fr)',
  gap: 44,
});

export const Card = styled('section')(({ theme }) => ({
  ...theme.typography.fieldValue,
  lineHeight: 1.5,
  fontWeight: 400,
  color: theme.maker.text.primary,
  background: theme.maker.surface.card,
  border: '1px solid #EFE7D8',
  borderRadius: theme.maker.additive.card.corner,
  padding: '6px 28px',
  minWidth: 0,
  containerType: 'inline-size',
  [PHONE]: { padding: '4px 20px' },
  '& > button:not(:first-of-type), & > div:first-of-type, & > [data-plain]': {
    borderTop: '1px solid #F3EDE1',
  },
  '& > div:last-child:not([data-plain])': { paddingBottom: theme.maker.space.md },
}));
export const Row = styled('button')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  width: '100%',
  background: 'none',
  padding: 0,
  border: 0,
  font: 'inherit',
  color: 'inherit',
  textAlign: 'left',
  '&:is(button)': { cursor: 'pointer' },
  '&&': { minHeight: 84, [PHONE]: { minHeight: 76 } },
  '&&[data-color]': { minHeight: 56 },
  '& > span:first-of-type': { flex: 1 },
  '&[aria-busy] > i': { marginRight: 10 },
  '& > svg': { marginLeft: 14, color: '#948B78' },
  '&:is(button):hover > span:first-of-type': {
    color: theme.maker.text.link,
    textDecoration: 'underline',
    textUnderlineOffset: 3,
  },
  '&:focus-visible': { outline: '2px solid ' + theme.maker.border.focused, outlineOffset: 2 },
}));
export const Thumb = styled('i')(({ theme }) => ({
  display: 'flex',
  borderRadius: theme.maker.corner.controlSm,
  '& > img': { height: 38, maxWidth: 130, objectFit: 'contain' },
  '&[data-kind="icon"] > img': { height: 24, width: 24 },
  '&[data-kind="logo"]:not([data-original])': { background: theme.maker.rail.bg },
  '&[data-kind="logo"][data-on-light]:not([data-original])': {
    background: theme.maker.additive.shell.onRail,
  },
}));
