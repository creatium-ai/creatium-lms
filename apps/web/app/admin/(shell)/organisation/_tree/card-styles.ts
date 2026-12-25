'use client';

import { styled, type CSSObject, type Theme } from '@mui/material/styles';
import { touchArea } from '../../../_ui/touch';
import { PHONE, TWO_CARDS } from './styles';

const CHEVRON = 24;
const WHOLE_LINE = '1 / -1';
const OPEN = '&[aria-expanded="true"]';

/** The tree, drawn as cards. An open unit is a heading, and what is under it are the cards below. */
export const TreeBox = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
  gap: theme.maker.space.lg,
  minWidth: 0,
  [TWO_CARDS]: { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' },
  [PHONE]: { gridTemplateColumns: 'minmax(0, 1fr)', gap: 0 },
}));

/** Ends the cards of an open unit, so the next unit beside it starts on a line of its own. */
export const GroupEnd = styled('div')(({ theme }) => ({
  gridColumn: WHOLE_LINE,
  height: theme.maker.space.xxs,
  [PHONE]: { height: theme.maker.space.lg },
}));

const heading = (theme: Theme): CSSObject => ({
  gridColumn: WHOLE_LINE,
  gridTemplateColumns: 'auto minmax(0, 1fr) auto',
  alignItems: 'center',
  minHeight: 44,
  padding: `0 ${theme.maker.space.xxs}px`,
  borderColor: 'transparent',
  borderRadius: theme.maker.corner.controlMd,
  background: 'none',
});

const phoneRow = (theme: Theme): CSSObject => ({
  gridTemplateColumns: 'auto minmax(0, 1fr) auto',
  alignContent: 'center',
  minHeight: 66,
  padding: `${theme.maker.space.sm}px 0`,
  border: 0,
  borderRadius: 0,
  background: 'none',
  '& + [role="treeitem"]': { borderTop: `1px solid ${theme.maker.border.default}` },
  '& + [role="treeitem"][aria-expanded="true"], &[aria-expanded="true"] + [role="treeitem"]': {
    borderTop: 0,
  },
});

export const RowBox = styled('div')(({ theme }) => ({
  ...theme.typography.body,
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr) auto',
  alignContent: 'start',
  columnGap: theme.maker.space.sm,
  rowGap: theme.maker.space.xxs,
  minHeight: 104,
  minWidth: 0,
  padding: '10px 10px 16px',
  boxSizing: 'border-box',
  border: `1px solid ${theme.maker.additive.card.edge}`,
  borderRadius: 22,
  background: theme.maker.additive.card.surface,
  color: theme.maker.scale.teal['700'],
  cursor: 'pointer',
  '&:hover': { borderColor: theme.maker.border.bold },
  [OPEN]: heading(theme),
  [PHONE]: { ...phoneRow(theme), [OPEN]: { ...heading(theme), minHeight: 52 } },
  '&:focus-visible': {
    outline: `2px solid ${theme.maker.border.focused}`,
    outlineOffset: 2,
  },
  '&[aria-disabled="true"]': { cursor: 'default', color: theme.maker.text.secondary },
}));

/** A picture for the team, picked by its name as a course's is. An open one is a heading without it. */
export const Picture = styled('img')({
  gridColumn: WHOLE_LINE,
  gridRow: 1,
  display: 'block',
  width: '100%',
  aspectRatio: '16 / 9',
  marginBottom: 8,
  objectFit: 'cover',
  borderRadius: 14,
  [PHONE]: { gridColumn: 1, gridRow: '1 / span 2', width: 64, marginBottom: 0, borderRadius: 12 },
});

export const Chevron = styled('span')(({ theme }) => ({
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gridColumn: 2,
  gridRow: '2 / span 2',
  alignSelf: 'center',
  width: CHEVRON,
  height: CHEVRON,
  ...touchArea(CHEVRON),
  color: theme.maker.text.secondary,
  '&:empty': { display: 'none' },
  [PHONE]: { gridColumn: 3, gridRow: '1 / span 2' },
  '[aria-expanded="true"] > &': { gridColumn: 1, gridRow: 1 },
}));

export const RowName = styled('span')(({ theme }) => ({
  gridColumn: 1,
  gridRow: 2,
  minWidth: 0,
  fontWeight: theme.typography.fontWeightMedium,
  overflowWrap: 'anywhere',
  [PHONE]: { gridColumn: 2, gridRow: 1 },
  '[aria-expanded="true"] > &': { gridColumn: 2, gridRow: 1 },
  '[aria-expanded="true"][aria-level="1"] > &': { ...theme.typography.sectionTitle },
}));

export const RowCount = styled('span')(({ theme }) => ({
  ...theme.typography.bodySm,
  position: 'relative',
  gridColumn: 1,
  gridRow: 3,
  [PHONE]: { gridColumn: 2, gridRow: 2 },
  color: theme.maker.text.secondary,
  '[aria-expanded="true"] > &': { gridColumn: 3, gridRow: 1 },
}));
