'use client';
import { styled } from '@mui/material/styles';
import { Button } from '@open-lms/maker-ui';
import { Card } from '../../../_ui/parts';
import { TouchButton } from '../../../_ui/TouchButton';

const phone = '@media (max-width: 700px)';
export const SaveRoom = styled('div')(({ theme }) => ({
  display: 'none',
  [theme.breakpoints.down('md')]: { display: 'block', height: 60 },
}));
export const Save = styled(Button)(({ theme }) => ({
  [theme.breakpoints.down('md')]: {
    '&&&': {
      position: 'fixed',
      bottom: 'calc(20px + env(safe-area-inset-bottom))',
      left: 20,
      right: 20,
      width: 'auto',
      height: 48,
      zIndex: theme.zIndex.appBar,
    },
    'body:has([data-phone-tabs]) &&&': {
      bottom: 'calc(max(14px, env(safe-area-inset-bottom)) + 70px)',
    },
  },
}));
export const Action = styled(TouchButton)(({ theme }) => ({
  '&&': {
    textDecoration: 'underline',
    textUnderlineOffset: 3,
    paddingInline: 0,
    minWidth: 0,
    justifySelf: 'start',
    color: theme.maker.text.link,
  },
}));
export const Panel = styled(Card)({
  padding: '24px 26px',
  [phone]: { padding: '20px 18px' },
  '&[data-levels]': { paddingBlock: 6 },
});
export const SkillRow = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'minmax(0,1fr) 190px 32px',
  alignItems: 'center',
  gap: 18,
  minHeight: 64,
  borderTop: '1px solid ' + theme.maker.border.default,
  '&:first-of-type': { border: 0 },
  '& > strong': { ...theme.typography.body, fontWeight: 500, overflowWrap: 'anywhere' },
  '&[data-standing]': { gridTemplateColumns: 'minmax(0,1fr) 190px 128px' },
  '& > small': {
    ...theme.typography.bodySm,
    textAlign: 'right',
    color: theme.maker.text.secondary,
  },
  [phone]: {
    '&&': { gridTemplateColumns: 'minmax(0,1fr) auto', gap: 10, paddingBlock: 14 },
    '& > div': { gridArea: '2 / 1 / 3 / -1' },
    '& > :last-child': { gridArea: '1 / 2' },
  },
}));
export const Scale = styled('div')(({ theme: { maker, typography } }) => ({
  display: 'grid',
  gridTemplateColumns: 'repeat(5,1fr)',
  gap: 5,
  '& > *': { background: maker.surface.inset, borderRadius: maker.corner.controlSm },
  '& > i': { height: 10, borderRadius: 4 },
  '& > label': {
    ...typography.label,
    position: 'relative',
    textAlign: 'center',
    height: 32,
    display: 'grid',
    placeItems: 'center',
    color: maker.text.secondary,
    [phone]: { height: 44 },
  },
  '& [data-filled]': { background: maker.input.color.rangeFill, color: maker.text.onAction },
  '& [data-needed]': {
    background: maker.scale.paper.white,
    boxShadow: 'inset 0 0 0 1.5px ' + maker.input.color.rangeFill,
  },
  '& input': {
    position: 'absolute',
    inset: 0,
    width: '100%',
    height: '100%',
    margin: 0,
    opacity: 0,
    cursor: 'pointer',
  },
  '& label:has(:focus-visible)': { outline: '2px solid ' + maker.border.focused, outlineOffset: 2 },
}));
export const Remove = styled(Button)({
  '&&': {
    justifySelf: 'end',
    padding: 0,
    minWidth: 44,
    minHeight: 44,
    marginInlineEnd: -14,
    [phone]: { marginBlock: -8 },
  },
});
export const Synced = styled('span')(({ theme }) => ({
  ...theme.typography.bodySm,
  color: theme.maker.text.secondary,
  marginInlineStart: 12,
  verticalAlign: 'middle',
}));
export const Member = styled('div')({
  display: 'flex',
  alignItems: 'center',
  gap: 12,
  minHeight: 50,
  overflowWrap: 'anywhere',
  '& > span:first-of-type': { flex: 'none', height: 32, width: 32, fontSize: 13 },
});
export const LEVELS = [1, 2, 3, 4, 5];
