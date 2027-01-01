'use client';

import { styled } from '@mui/material/styles';

export { PolicyLink as PersonLink, When as Soft } from '../policies/_screen/styles';

export const List = styled('ul')({ margin: 0, padding: 0, listStyle: 'none', minWidth: 0 });

export const Report = styled('li')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.sm,
  minWidth: 0,
  paddingBlock: theme.maker.space.md,
  borderTop: `1px solid ${theme.maker.border.default}`,
  '&:last-of-type': { paddingBottom: 0 },
}));

export const Head = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: theme.maker.space.sm,
  '& > div': { display: 'grid', minWidth: 0 },
}));

export const Lines = styled('ol')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.sm,
  margin: 0,
  padding: 0,
  listStyle: 'none',
}));

/** The reported one is marked with a line in front of it. */
export const Line = styled('li')(({ theme }) => ({
  ...theme.typography.bodySm,
  minWidth: 0,
  paddingInlineStart: theme.maker.space.sm,
  color: theme.maker.text.secondary,
  borderInlineStart: '2px solid transparent',
  '& strong': { color: theme.maker.text.primary, fontWeight: 600 },
  '&[data-reported="true"]': { borderInlineStartColor: theme.maker.border.bold },
}));

export const Text = styled('p')(({ theme }) => ({
  margin: 0,
  color: theme.maker.text.primary,
  whiteSpace: 'pre-wrap',
  overflowWrap: 'anywhere',
}));
