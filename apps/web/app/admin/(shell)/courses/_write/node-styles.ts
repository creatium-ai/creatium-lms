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
  gap: 2,
  padding: 3,
  '& button': {
    ...theme.typography.label,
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
  ...theme.typography.body2,
  display: 'grid',
  justifyItems: 'center',
  gap: 6,
  padding: '36px 20px',
  textAlign: 'center',
  color: theme.maker.text.secondary,
  '& > b': { fontWeight: 600, color: theme.maker.text.primary },
  '& > svg': { width: 28, height: 28, color: theme.maker.scale.teal['700'] },
}));

export const TableBar = styled('div')(({ theme }) => ({
  ...glass(theme),
  position: 'absolute',
  insetInlineStart: 0,
  display: 'flex',
  gap: 2,
  padding: 3,
}));

/** Two parts of a page that are not the same while they are written: a table and a fold-out. */
export const writtenBoxes = (theme: Theme): CSSObject => ({
  '& > .tableWrapper.is-here': { marginBottom: 64 },
  '& .selectedCell': { background: theme.maker.scale.gold['100'] },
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
