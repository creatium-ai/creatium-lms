'use client';

import { styled } from '@mui/material/styles';

export * from '../../../_list/styles';
export * from './row-styles';

const ROOMY = '@container page (min-width: 720px)';
const NARROWEST = '@container page (max-width: 320px)';

/** The search, then the menu. Where there is room the search is small. */
export const Toolbar = styled('div')(({ theme }) => ({
  display: 'grid',
  // The search keeps room for its own words on the narrowest phone, and the menu gives way.
  gridTemplateColumns: 'minmax(160px, 1fr) auto',
  // The menu's button is as tall as the search.
  alignItems: 'stretch',
  gap: theme.maker.space.xs,
  minWidth: 0,
  [NARROWEST]: { '& div:has(> input)': { paddingInlineEnd: 6 } },
  [ROOMY]: { gridTemplateColumns: 'minmax(0, 320px) auto' },
}));

/** Two choices together can be long, and the search needs its room on a phone. */
export const FilterButton = styled('span')({
  display: 'flex',
  minWidth: 0,
  maxWidth: 176,
  '& > button': { minWidth: 0, height: 'auto', paddingInline: '16px 12px', fontWeight: 500 },
  '& > button svg': { flex: 'none' },
  '& > button span': { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  [NARROWEST]: { '& > button': { paddingInline: '14px 10px' } },
  [ROOMY]: { maxWidth: 'none' },
});

/** On a phone only the one main button is drawn, and the rest is behind a small menu. */
export const WideAction = styled('span')(({ theme }) => ({
  display: 'inline-flex',
  [theme.breakpoints.down('sm')]: { display: 'none' },
}));
export const PhoneAction = styled('span')(({ theme }) => ({
  display: 'none',
  [theme.breakpoints.down('sm')]: { display: 'inline-flex' },
}));
