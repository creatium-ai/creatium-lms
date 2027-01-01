'use client';

import { styled } from '@mui/material/styles';
import { makerTokens as t } from '@open-lms/maker-ui';
import { NARROW, Sheet } from '../write-styles';
import { Outline } from './outline-styles';
import { Header, WIDE, Workspace } from './styles';

export const Bar = styled(Header)(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: '1fr minmax(0, 2fr) 1fr',
  alignItems: 'center',
  boxSizing: 'border-box',
  minHeight: 'var(--history-top)',
  paddingBlock: t.space.xs,
  gap: t.space.xs,
  '& > button:first-child': { justifySelf: 'start' },
  '& > button:last-child': { justifySelf: 'end' },
  '& > span': {
    fontSize: 18,
    fontWeight: t.fontWeight.medium,
    color: theme.maker.scale.teal['700'],
    letterSpacing: '-0.02em',
    textAlign: 'center',
    overflow: 'hidden',
    whiteSpace: 'nowrap',
    textOverflow: 'ellipsis',
  },
  [NARROW]: {
    minHeight: 0,
    gridTemplateColumns: 'minmax(0, auto) minmax(0, auto)',
    justifyContent: 'space-between',
    '& > span': { display: 'none' },
    '& > button': { paddingInline: t.space.xs },
  },
}));

export const Area = styled(Workspace)({
  [WIDE]: {
    gridTemplateColumns:
      'minmax(0, 1fr) min(calc(816px * var(--sheet-zoom)), 100% - 280px) minmax(280px, 1fr)',
  },
});

export const List = styled(Outline)(({ theme }) => ({
  boxSizing: 'border-box',
  maxHeight: '30dvh',
  '& > div': { padding: t.space.xs },
  '& > button > span': { display: 'block', color: theme.maker.text.secondary },
  '& > button[aria-current="true"]': {
    background: theme.maker.surface.card,
    borderColor: theme.maker.border.focused,
  },
  '& > p': { padding: '8px 12px', margin: 0, color: theme.maker.text.secondary },
  '& > p > button': { marginInline: -t.space.xs, display: 'block' },
  [WIDE]: {
    gridColumn: 3,
    width: 280,
    maxWidth: 280,
    marginRight: 0,
    top: 'var(--history-top)',
    maxHeight: 'calc(100dvh - var(--history-top))',
  },
}));

/** It keeps its size while the page is zoomed. */
export const Choice = styled('div')({
  zoom: 'calc(1 / var(--sheet-zoom))',
  display: 'flex',
  justifyContent: 'flex-end',
  paddingBlockEnd: t.space.xxs,
});

/** What one of two versions has. The line differs, so the color does not tell it alone. */
export const Only = styled('div')(({ theme }) => ({
  marginBlock: t.space.sm,
  paddingInlineStart: t.space.sm,
  borderInlineStart: `4px solid ${theme.maker.border.focused}`,
  '&[data-from="version"]': { borderInlineStartStyle: 'dotted' },
  '& > strong': {
    ...theme.typography.label,
    display: 'block',
    color: theme.maker.text.secondary,
  },
}));

export const Preview = styled(Sheet)({
  cursor: 'auto',
  overflowWrap: 'anywhere',
  display: 'flow-root',
  '& a': { pointerEvents: 'none' },
});
