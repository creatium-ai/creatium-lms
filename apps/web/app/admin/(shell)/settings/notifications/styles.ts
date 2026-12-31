'use client';

import { styled } from '@mui/material/styles';
import { Card } from '../../../_ui/parts';
import { SettingsStack, rowLine, rowStates } from '../../../_ui/settings-styles';

const none = 'none';
const flex = 'flex';
const center = 'center';
const block = 'block';
const anywhere = 'anywhere';
const grid = 'grid';
const box = styled('div');
const column = 'minmax(0, 1fr)';
const narrow = '@media (max-width: 599px)';

export const Stack = styled(SettingsStack)({
  maxWidth: 760,
  gridTemplateColumns: column,
  gap: 34,
  '&[data-writing]': { maxWidth: 960 },
  '& button[data-variant]': { minHeight: 44 },
});

export const Row = styled('summary')(({ theme }) => ({
  ...rowLine(theme),
  ...rowStates(theme),
  minHeight: 68,
  cursor: 'pointer',
  listStyle: none,
  '&::-webkit-details-marker': { display: none },
  '& > svg': { flex: none },
  'details[open] & > svg': { transform: 'rotate(90deg)' },
  [narrow]: { gap: 8 },
}));

export const Words = styled('span')(({ theme }) => ({
  ...theme.typography.body,
  display: flex,
  alignItems: center,
  flex: 1,
  gap: '3px 16px',
  minWidth: 0,
  color: theme.maker.text.secondary,
  '& > span:first-of-type': { flex: 1, minWidth: 0 },
  '& strong': {
    display: block,
    fontWeight: 500,
    fontSize: 17,
    color: theme.maker.scale.teal['700'],
  },
  '& small': { display: block, fontSize: 14 },
  overflowWrap: anywhere,
  [narrow]: { display: grid, fontSize: 14 },
}));

export const Details = box(({ theme }) => ({
  ...theme.typography.bodySm,
  padding: '0 var(--row-side) 12px',
  overflowWrap: anywhere,
  color: theme.maker.text.secondary,
  '& p': { margin: '0 0 4px' },
}));

export const Columns = box({
  display: grid,
  gridTemplateColumns: `${column} 336px`,
  gap: 20,
  '@media (max-width: 999px)': { gridTemplateColumns: column },
});

export const FormCard = styled(Card)({
  padding: 34,
  '& form': { display: grid, gridTemplateColumns: column, gap: 22 },
  '& input': { minWidth: 0 },
  '& textarea': { minHeight: 94 },
  [narrow]: { padding: 18 },
});

export const Pair = box({
  display: grid,
  gap: 16,
  gridTemplateColumns: `${column} ${column}`,
  [narrow]: { gridTemplateColumns: column },
});

export const Buttons = box({
  display: flex,
  flexWrap: 'wrap',
  alignItems: center,
  justifyContent: 'space-between',
  gap: 8,
  marginTop: 8,
});

export const Preview = styled('aside')(({ theme: { maker } }) => ({
  textAlign: center,
  borderRadius: 24,
  padding: '34px 18px',
  color: maker.text.onAction,
  background: `linear-gradient(${maker.scale.teal['600']},${maker.scale.teal['800']})`,
  fontSize: 15,
  fontWeight: 600,
  '& time': {
    display: block,
    fontSize: 60,
    lineHeight: 1.1,
    letterSpacing: '-0.04em',
    marginBottom: 30,
  },
  [narrow]: { padding: 16, '& time': { fontSize: 36, marginBottom: 16 } },
}));

export const Sample = box(({ theme: { maker } }) => ({
  background: maker.surface.actionSecondary,
  display: flex,
  gap: 12,
  padding: 14,
  borderRadius: 20,
  textAlign: 'left',
  color: maker.text.primary,
  fontSize: 14,
  fontWeight: 400,
  lineHeight: 1.4,
  '& > span': {
    display: grid,
    placeItems: center,
    width: 40,
    height: 40,
    flex: none,
    borderRadius: 10,
    background: maker.surface.action,
    color: maker.text.onAction,
  },
  '& div': { flex: 1, minWidth: 0, overflowWrap: anywhere, whiteSpace: 'pre-wrap' },
  '& small': { float: 'right', marginLeft: 6, color: maker.text.secondary, fontSize: 13 },
  '& strong': { display: block, fontWeight: 600 },
}));

export const WithIcon = box(({ theme }) => ({
  minWidth: 0,
  position: 'relative',
  '& > svg': {
    position: 'absolute',
    left: 15,
    bottom: 15,
    color: theme.maker.surface.action,
    pointerEvents: none,
  },
  '& [role="combobox"]': { paddingInlineStart: 42 },
}));
