'use client';

import { styled, type CSSObject, type Theme } from '@mui/material/styles';
import { foldTitle, chevron } from '../../../../_page/part-styles';
import { COARSE, glass, ring, TARGET, TOUCH } from './write-styles';

/** Under a chosen picture, video or button. */
export const Chosen = styled('div')({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: 8,
  marginTop: 10,
});

export const Sizes = styled('div')(({ theme }) => ({
  ...glass(theme),
  display: 'flex',
  flexWrap: 'wrap',
  maxWidth: '100%',
  gap: 2,
  padding: 3,
  '& button': {
    ...theme.typography.label,
    whiteSpace: 'nowrap',
    minHeight: 32,
    paddingInline: 12,
    border: 0,
    borderRadius: 8,
    background: 'transparent',
    color: theme.maker.text.primary,
    cursor: 'pointer',
    '&[aria-pressed="true"]': {
      background: theme.maker.scale.gold['100'],
      color: theme.maker.scale.teal['700'],
    },
    ...ring(theme),
    [COARSE]: { minHeight: TOUCH },
  },
}));

/** Stands for the package while the page is written. It plays only for a learner. */
export const PackageCard = styled('div')(({ theme }) => ({
  ...glass(theme),
  ...theme.typography.bodySm,
  display: 'grid',
  justifyItems: 'center',
  gap: 6,
  padding: '36px 20px',
  textAlign: 'center',
  color: theme.maker.text.secondary,
  '& > b': { fontWeight: 600, color: theme.maker.text.primary },
  '& > svg': { width: 28, height: 28, color: theme.maker.scale.teal['700'] },
}));

export const Empty = styled('div')(({ theme }) => ({
  ...glass(theme),
  ...theme.typography.bodySm,
  padding: 20,
  textAlign: 'center',
  color: theme.maker.text.secondary,
}));

export const TableBar = styled('div')(({ theme }) => ({
  ...glass(theme),
  position: 'absolute',
  insetInlineStart: 0,
  zIndex: 1,
  display: 'flex',
  flexWrap: 'wrap',
  gap: 2,
  maxWidth: '100%',
  boxSizing: 'border-box',
  padding: 3,
}));

export const CellColors = styled('div')(({ theme }) => ({
  display: 'flex',
  flex: '1 0 100%',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: 8,
  padding: '6px 5px 3px',
  borderTop: `1px solid ${theme.maker.border.default}`,
}));

const writtenTable = (theme: Theme): CSSObject => ({
  '& > .tableWrapper.is-here': {
    marginBottom: 64,
    [theme.breakpoints.down('sm')]: { marginBottom: 150 },
  },
  '& .tableWrapper :is(td, th)': { position: 'relative' },
  // The edge of a column, to drag it by.
  '& .column-resize-handle': {
    position: 'absolute',
    insetInlineEnd: -2,
    top: 0,
    bottom: 0,
    width: 4,
    background: theme.maker.scale.gold['400'],
    pointerEvents: 'none',
  },
  '&.resize-cursor': { cursor: 'col-resize' },
  '& .selectedCell': { background: theme.maker.scale.gold['100'] },
});

/** Two parts of a page that are not the same while they are written: a table and a fold-out. */
export const writtenBoxes = (theme: Theme): CSSObject => ({
  ...writtenTable(theme),
  '& [data-type="details"]': {
    position: 'relative',
    '& > button': {
      position: 'absolute',
      insetInlineEnd: 10,
      top: 8,
      width: TARGET,
      height: TARGET,
      border: 0,
      borderRadius: 8,
      background: 'transparent',
      cursor: 'pointer',
      '&::before': chevron(theme),
      ...ring(theme),
    },
    '&.is-open > button::before': { transform: 'rotate(180deg)' },
  },
  '& summary': { ...foldTitle(theme), listStyle: 'none', cursor: 'text' },
  '& summary.is-empty::before': {
    content: 'attr(data-placeholder)',
    float: 'left',
    height: 0,
    fontWeight: 400,
    color: theme.maker.text.secondary,
    pointerEvents: 'none',
  },
});
