'use client';

import { styled } from '@mui/material/styles';
import { NARROWEST_CONTENT, ROOMY_CONTENT } from '../../../_list/styles';

export * from '../../../_list/styles';
export * from './row-styles';

/** The search, then the menu. Where there is room the search is small. */
export const Toolbar = styled('div')(({ theme }) => ({
  display: 'grid',
  // The search keeps room for its own words on the narrowest phone, and the menu gives way.
  gridTemplateColumns: 'minmax(160px, 1fr) auto',
  // The menu's button is as tall as the search.
  alignItems: 'stretch',
  gap: theme.maker.space.xs,
  minWidth: 0,
  [NARROWEST_CONTENT]: { '& div:has(> input)': { paddingInlineEnd: 6 } },
  [ROOMY_CONTENT]: { gridTemplateColumns: 'minmax(0, 320px) auto' },
}));

/** On a phone only the one main button is drawn, and the rest is behind a small menu. */
export const WideAction = styled('span')(({ theme }) => ({
  display: 'inline-flex',
  [theme.breakpoints.down('sm')]: { display: 'none' },
}));
export const PhoneAction = styled('span')(({ theme }) => ({
  display: 'none',
  [theme.breakpoints.down('sm')]: { display: 'inline-flex' },
}));
