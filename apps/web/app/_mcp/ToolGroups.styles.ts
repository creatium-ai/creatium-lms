'use client';

import { styled } from '@mui/material/styles';
import { touchTarget } from '@open-lms/maker-ui';

/** The tile of a row, and how far its tools stand in to line up with its name. */
const TILE = 44;
/** Narrower than this and the count goes under the words. */
const WORDS_WIDTH = 260;
/** Narrower than this and the tools are one column. */
const TOOL_WIDTH = 300;
const COUNT_HEIGHT = 32;

const list = { margin: 0, padding: 0, listStyle: 'none' } as const;

export const Groups = styled('ul')(list);

export const Group = styled('li')(({ theme }) => ({
  paddingBlock: 14,
  borderTop: `1px solid ${theme.maker.border.default}`,
  '&:last-of-type': { paddingBottom: 0 },
}));

export const Row = styled('div')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: theme.maker.space.md,
}));

// White in every theme, as under the marks of the assistants above it.
export const Tile = styled('span')(({ theme }) => ({
  display: 'grid',
  flex: 'none',
  placeItems: 'center',
  width: TILE,
  height: TILE,
  borderRadius: 14,
  backgroundColor: theme.palette.common.white,
  color: theme.maker.scale.teal['700'],
}));

export const Main = styled('div')(({ theme }) => ({
  display: 'flex',
  flex: '1 1 0',
  flexWrap: 'wrap',
  alignItems: 'center',
  columnGap: theme.maker.space.md,
  minWidth: 0,
}));

export const Words = styled('div')({ flex: `1 1 ${WORDS_WIDTH}px`, minWidth: 0 });

export const NameLine = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: `${theme.maker.space.xxs}px 10px`,
}));

export const Name = styled('span')(({ theme }) => ({
  ...theme.typography.label,
  color: theme.maker.text.primary,
}));

export const Who = styled('span')(({ theme }) => ({
  ...theme.typography.caption,
  paddingInline: 10,
  border: `1px solid ${theme.maker.scale.teal['200']}`,
  borderRadius: theme.maker.corner.pill,
  color: theme.maker.scale.teal['700'],
  fontWeight: theme.typography.fontWeightMedium,
}));

export const Line = styled('span')(({ theme }) => ({
  ...theme.typography.bodySm,
  display: 'block',
  color: theme.maker.text.secondary,
}));

export const Count = styled('button')(({ theme }) => ({
  ...theme.typography.label,
  ...touchTarget(COUNT_HEIGHT),
  display: 'inline-flex',
  flex: 'none',
  alignItems: 'center',
  gap: theme.maker.space.xxs,
  height: COUNT_HEIGHT,
  padding: 0,
  border: 0,
  borderRadius: theme.maker.corner.controlXs,
  background: 'none',
  color: theme.maker.scale.teal['700'],
  cursor: 'pointer',
  '&:hover': { textDecoration: 'underline' },
  '&:focus-visible': { outline: `2px solid ${theme.maker.border.focused}`, outlineOffset: 2 },
  '& svg': { transition: 'transform 150ms' },
  '&[aria-expanded="true"] svg': { transform: 'rotate(180deg)' },
  '@media (prefers-reduced-motion: reduce)': { '& svg': { transition: 'none' } },
}));

export const Tools = styled('ul')(({ theme }) => ({
  ...list,
  display: 'grid',
  gridTemplateColumns: `repeat(auto-fill, minmax(min(100%, ${TOOL_WIDTH}px), 1fr))`,
  columnGap: 40,
  paddingBlock: `${theme.maker.space.sm}px ${theme.maker.space.xs}px`,
  paddingInlineStart: TILE + theme.maker.space.md,
  [theme.breakpoints.down('sm')]: { paddingInlineStart: 0 },
  '&[hidden]': { display: 'none' },
}));

export const Tool = styled('li')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: theme.maker.space.xs,
  minHeight: 36,
}));

export const ToolName = styled('span')(({ theme }) => ({
  ...theme.typography.bodySm,
  flex: '1 1 0',
  minWidth: 0,
  color: theme.maker.text.primary,
  overflowWrap: 'anywhere',
}));
