'use client';

import { alpha, styled } from '@mui/material/styles';
import { SHORT_SCREEN, ToggleGroup } from '@open-lms/maker-ui';
import { Round as PlainRound } from '../../_library/add-styles';

export const Steps = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: 24,
  minWidth: 0,
  '&[hidden]': { display: 'none' },
  [theme.breakpoints.down('sm')]: { gap: 22 },
}));

/** Takes focus when a step opens that has no first field. */
export const Title = styled('span')({ outline: 'none' });

/** What a lesson is, in a circle: teal to watch or read, gold to practice. */
export const Round = styled(PlainRound)(({ theme }) => ({
  background: alpha(theme.maker.scale.teal['100'], 0.5),
  '&[data-tone="gold"]': {
    background: theme.maker.scale.gold['100'],
    color: theme.maker.scale.gold['700'],
  },
  '& svg': { width: 20, height: 20 },
  [theme.breakpoints.down('sm')]: { width: 42, height: 42 },
}));

export const Note = styled('p')(({ theme }) => ({
  ...theme.typography.bodySm,
  margin: 0,
  color: theme.maker.text.secondary,
}));

/** Why nothing more goes in, on a low screen: the bar at the bottom that says it has no room there. */
export const Limit = styled(Note)({
  display: 'none',
  marginBottom: 16,
  [SHORT_SCREEN]: { display: 'block' },
});

export const Rows = styled('div')({ display: 'grid', gap: 12, minWidth: 0 });

/** Link or embed code: the chosen one is a white key on a teal track. */
export const Formats = styled(ToggleGroup)(({ theme }) => {
  const { scale, surface } = theme.maker;
  const edge = `0 0 0 1px ${alpha(scale.teal['700'], 0.15)}`;
  return {
    justifySelf: 'start',
    flexWrap: 'nowrap',
    gap: 2,
    padding: 3,
    border: 0,
    borderRadius: 12,
    background: alpha(scale.teal['700'], 0.08),
    '& > button': {
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      minHeight: 36,
      padding: '0 18px',
      border: 0,
      borderRadius: 9,
      background: 'none',
      fontSize:theme.typography.fieldValue.fontSize,
    },
    '& > button[aria-pressed="true"], & > button[aria-pressed="true"]:hover': {
      background: surface.card,
      color: scale.teal['700'],
      fontWeight: 600,
      boxShadow: edge,
    },
    [theme.breakpoints.down('sm')]: {
      display: 'flex',
      justifySelf: 'stretch',
      '& > button': { flex: 1, minHeight: 44, padding: '0 6px' },
    },
  };
});

export const Recognized = styled('p')(({ theme }) => ({
  ...theme.typography.bodySm,
  display: 'flex',
  alignItems: 'center',
  gap: 12,
  margin: 0,
  padding: '12px 14px',
  borderRadius: 14,
  background: alpha(theme.maker.scale.teal['100'], 0.8),
  color: theme.maker.scale.teal['700'],
  '& b': { fontWeight: 600 },
  '& svg': { flex: 'none' },
}));

/** Always there, so a screen reader hears what arrives. Empty, it takes no room. */
export const Said = styled('div')({ '&:empty': { position: 'absolute' } });

/** Its name beside the module it goes to. */
export const Two = styled('div')(({ theme }) => ({
  display: 'grid',
  gridAutoFlow: 'column',
  gridAutoColumns: 'minmax(0, 1fr)',
  alignItems: 'start',
  gap: 16,
  [theme.breakpoints.down('sm')]: { gridAutoFlow: 'row', gap: 20 },
}));

export const Summary = styled('p')(({ theme }) => ({
  ...theme.typography.bodySm,
  margin: 0,
  color: theme.maker.text.secondary,
  '& button': { marginInlineStart: 4 },
  // Beside the line, so it is not alone and indented on a second one.
  [theme.breakpoints.down('sm')]: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    '& button': { flex: 'none', minHeight: 44, marginInline: '0 -4px' },
  },
}));

export const TextButton = styled('button')(({ theme }) => ({
  ...theme.typography.bodySm,
  padding: '4px',
  border: 0,
  borderRadius:theme.maker.corner.controlXs,
  background: 'none',
  color: theme.maker.scale.teal['700'],
  fontWeight: 600,
  cursor: 'pointer',
  '&:hover': { textDecoration: 'underline' },
  '&:focus-visible': { outline: `2px solid ${theme.maker.border.focused}`, outlineOffset: 1 },
}));

/** The one thing in the dialog's foot, so a phone can put what is added over the buttons. */
export const Foot = styled('div')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'flex-end',
  gap: 8,
  width: '100%',
  minWidth: 0,
  '&& > button':{borderRadius:theme.maker.corner.controlMd,paddingInline:theme.maker.controlPaddingX.md+theme.maker.space.xxs,minHeight:theme.maker.controlHeight.md},
  '&[data-start] > button': { border: '1px solid ' + theme.maker.border.default },
  '&[data-library-foot]': {
    [theme.breakpoints.down('sm')]: {
      '& > button:first-of-type': { display: 'none' },
      '& > button:last-of-type': { flex: 'none' },
      '& > div': { flex: 1 },
      '& > div span:not([role])': { display: 'none' },
    },
  },
  // The way out is a button too, as in the other dialogs.
  '& > button:first-of-type:not(:last-of-type)': {
    border: `1px solid ${theme.maker.border.default}`,
    background:theme.maker.surface.actionSecondary,
  },
  [theme.breakpoints.down('sm')]: {
    flexWrap: 'wrap',
    gap: '14px 10px',
    '& > button': { flex: 1, minHeight: theme.maker.controlHeight.lg },
  },
  [SHORT_SCREEN]: { flexWrap: 'nowrap' },
}));

export const Receipt = styled('div')(({ theme }) => ({
  flex: 1,
  display: 'flex',
  alignItems: 'center',
  gap: 13,
  minWidth: 0,
  '& > :last-child': { minWidth: 0 },
  [theme.breakpoints.down('sm')]: { flex: '0 0 100%' },
  // The buttons are beside the title there. What was added is still said to a screen reader.
  [SHORT_SCREEN]: { position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0 },
}));

export const What = styled('b')(({ theme }) => ({
  ...theme.typography.label,
  display: 'block',
  fontSize:theme.typography.fieldValue.fontSize,
  fontWeight:theme.typography.label.fontWeight,
}));

export const Where = styled('span')(({ theme }) => ({
  ...theme.typography.bodySm,
  display: 'block',
  overflow: 'hidden',
  color: theme.maker.text.secondary,
  fontSize:theme.typography.caption.fontSize,
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
}));

export const WithPreview = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr) minmax(200px, 35%)',
  alignItems: 'start',
  gap: 32,
  minWidth: 0,
  [theme.breakpoints.down('md')]: { gridTemplateColumns: 'minmax(0, 1fr)', gap: 18 },
}));

export const Chooser = styled('div')(({theme})=>({
  display:'grid',gap:12,
  [theme.breakpoints.down('sm')]:{
    gridTemplateColumns:'repeat(2,minmax(0,1fr))',
    '& > ul, & > p, & > div > span':{gridColumn:'1/-1'},
  },
}));
export const MoreChoices = styled('div')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  flexWrap: 'wrap',
  columnGap:theme.maker.space.md,
  rowGap: 6,
  ...theme.typography.label,
  fontSize: 15,
  '& > span': { marginRight: 'auto' },
  '& > button': { fontSize: theme.typography.caption.fontSize },
  [theme.breakpoints.down('sm')]: {
    display:'contents',
    '& > button':{order:3,minHeight:theme.maker.controlHeight.input},
  },
}));
