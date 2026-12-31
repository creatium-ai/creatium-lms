'use client';

import { styled } from '@mui/material/styles';

const PHONE = '@container import (max-width: 559.95px)';

/** The step the import is at. Its parts ask how wide it is. */
export const Steps = styled('div')(({ theme }) => ({
  container: 'import / inline-size',
  display: 'grid',
  gap: theme.maker.space.lg,
  minWidth: 0,
}));

/** One part of a step, with a line over every part but the first. */
export const Panel = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.md,
  minWidth: 0,
  '& + &': {
    paddingTop: theme.maker.space.lg,
    borderTop: `1px solid ${theme.maker.border.default}`,
  },
  '&:focus': { outline: 'none' },
}));

export const Title = styled('h2')(({ theme }) => ({
  ...theme.typography.sectionHeader,
  margin: 0,
  minWidth: 0,
  overflowWrap: 'anywhere',
  color: theme.maker.text.primary,
  '&:focus': { outline: 'none' },
}));

export const Soft = styled('p')(({ theme }) => ({
  ...theme.typography.bodySm,
  margin: 0,
  overflowWrap: 'anywhere',
  color: theme.maker.text.secondary,
}));

export const Heading = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.xxs,
  minWidth: 0,
}));

/** A heading and, at its end, what can be done with all that is under it. */
export const HeadingRow = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'flex-start',
  justifyContent: 'space-between',
  gap: theme.maker.space.sm,
  minWidth: 0,
  '& > div': { flex: '1 1 260px' },
  [PHONE]: { '& > button': { flex: '1 1 auto', height: 'auto', minHeight: 48 } },
}));

export const Waiting = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'auto minmax(0, 1fr)',
  alignItems: 'center',
  gap: theme.maker.space.sm,
}));

export const Columns = styled('dl')(({ theme }) => ({
  ...theme.typography.bodySm,
  display: 'grid',
  gridTemplateColumns: 'max-content minmax(0, 1fr)',
  gap: `${theme.maker.space.xs}px ${theme.maker.space.lg}px`,
  margin: 0,
  '& > dt': { fontWeight: theme.typography.fontWeightMedium, color: theme.maker.text.primary },
  '& > dd': { margin: 0, color: theme.maker.text.secondary },
}));

export const Counts = styled('ul')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
  '&:has(> :nth-of-type(4))': { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' },
  gap: theme.maker.space.sm,
  margin: 0,
  padding: 0,
  listStyle: 'none',
  '& > li': {
    display: 'grid',
    alignContent: 'start',
    minWidth: 0,
    padding: `${theme.maker.space.sm}px ${theme.maker.space.md}px`,
    border: `1px solid ${theme.maker.border.default}`,
    borderRadius: theme.maker.corner.controlLg,
    [PHONE]: { padding: theme.maker.space.sm },
  },
}));

export const Count = styled('span')(({ theme }) => ({
  ...theme.typography.statValue,
  color: theme.maker.text.primary,
}));

export const Lines = styled('ol')(({ theme }) => ({
  // The phone card clips the focus ring if the list reaches its edges.
  marginBlock: 0,
  marginInline: theme.maker.space.xxs,
  padding: 0,
  listStyle: 'none',
  borderTop: `1px solid ${theme.maker.border.default}`,
}));

/** One line of the file: its number, who it is about, then what else it says. */
export const Line = styled('li')(({ theme }) => ({
  ...theme.typography.bodySm,
  display: 'grid',
  gridTemplateColumns: '80px minmax(0, 1fr) minmax(0, 1fr)',
  gap: `${theme.maker.space.xxs}px ${theme.maker.space.md}px`,
  minWidth: 0,
  scrollMarginBlock: theme.maker.space.xs,
  paddingInline: theme.maker.space.xxs,
  paddingBlock: theme.maker.space.sm,
  borderBottom: `1px solid ${theme.maker.border.default}`,
  overflowWrap: 'anywhere',
  [PHONE]: { gridTemplateColumns: 'minmax(0, 1fr)' },
  '&:last-of-type': { borderBottom: 0, paddingBottom: 0 },
  '&:focus-visible': {
    outline: `${theme.maker.borderWidth.focused}px solid ${theme.maker.border.focused}`,
    boxShadow: theme.maker.ring.focused,
  },
}));

export const LineNumber = styled('span')(({ theme }) => ({
  color: theme.maker.text.secondary,
  fontVariantNumeric: 'tabular-nums',
}));

export const Who = styled('span')(({ theme }) => ({
  display: 'grid',
  // Beside a longer cell, a name and its email stay together.
  alignContent: 'start',
  minWidth: 0,
  '& b': { fontWeight: theme.typography.fontWeightMedium, color: theme.maker.text.primary },
  '& > span': { color: theme.maker.text.secondary },
}));

/** What is left to do, and under it the people it is about. */
export const Step = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.xs,
  minWidth: 0,
}));

export const Names = styled('ul')(({ theme }) => ({
  ...theme.typography.bodySm,
  margin: 0,
  paddingLeft: theme.maker.space.lg,
  overflowWrap: 'anywhere',
  color: theme.maker.text.primary,
}));

export const ShowRest = styled('summary')(({ theme }) => ({
  ...theme.typography.bodySm,
  display: 'list-item',
  width: 'fit-content',
  minHeight: 44,
  lineHeight: '44px',
  marginLeft: theme.maker.space.xs,
  cursor: 'pointer',
  color: theme.maker.text.primary,
}));

export const Buttons = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: theme.maker.space.sm,
  // What is imported can be too long for one line of a phone, and none of it may be cut.
  '& > button': { minHeight: 44, height: 'auto', paddingBlock: 8, whiteSpace: 'normal' },
  [PHONE]: { '& > button': { flex: '1 1 auto', minHeight: 48 } },
}));
