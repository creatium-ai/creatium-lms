'use client';

import { styled } from '@mui/material/styles';
import { paleGold } from '../_outline/rows-styles';

/** No room is taken while nothing waits. What is said stays in the tree, or it would not be heard. */
export const Waiting = styled('div')({
  '& > :not(:empty)': { marginBottom: 24 },
  '& > [role="status"]': { outline: 'none' },
});

/** Pale gold, as whatever asks for something in the admin area. */
export const Card = styled('section')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'auto minmax(0, 1fr)',
  gap: theme.maker.space.md,
  padding: '18px 24px',
  border: `1px solid ${theme.maker.scale.gold['200']}`,
  borderRadius: 24,
  background: paleGold(theme),
  color: theme.maker.text.primary,
  '& > svg': { marginTop: 2, color: theme.maker.scale.teal['700'] },
  '& h2': { ...theme.typography.body1, margin: 0, fontWeight: 600 },
  '& p': { ...theme.typography.body2, margin: '2px 0 0' },
  '& ul': { display: 'grid', gap: 12, margin: '12px 0 0', padding: 0, listStyle: 'none' },
  '& li': { display: 'flex', alignItems: 'center', gap: 16, justifyContent: 'space-between' },
  [theme.breakpoints.down('sm')]: {
    padding: 16,
    '& li': { flexDirection: 'column', alignItems: 'stretch', gap: 10 },
  },
}));

export const Words = styled('div')(({ theme }) => ({
  display: 'grid',
  minWidth: 0,
  overflowWrap: 'anywhere',
  '& > small': { ...theme.typography.body2, color: theme.maker.text.secondary },
}));

export const Body = styled('div')({
  display: 'grid',
  gap: 24,
  '& > [role="alert"]:empty': { display: 'none' },
  '& p': { margin: 0 },
});

export const Fact = styled('section')(({ theme }) => ({
  '& > h3': { ...theme.typography.body2, margin: '0 0 8px', fontWeight: 600 },
}));

export const Sides = styled('dl')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
  gap: 16,
  margin: 0,
  '&[data-one]': { gridTemplateColumns: 'minmax(0, 1fr)' },
  [theme.breakpoints.down('sm')]: { gridTemplateColumns: 'minmax(0, 1fr)' },
}));

export const Side = styled('div')(({ theme }) => ({
  minWidth: 0,
  padding: 16,
  border: `1px solid ${theme.maker.border.default}`,
  borderRadius: 16,
  overflowWrap: 'anywhere',
  '&[data-new]': { borderColor: theme.maker.scale.teal['700'] },
  '& > dt': { ...theme.typography.body2, marginBottom: 6, color: theme.maker.text.secondary },
  '& > dd': { margin: 0 },
  '& > dd > ul': { margin: 0, paddingInlineStart: 20 },
  '& > dd > p': { whiteSpace: 'pre-line' },
}));

export const Nothing = styled('span')(({ theme }) => ({ color: theme.maker.text.secondary }));
