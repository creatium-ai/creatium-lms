'use client';

import { styled } from '@mui/material/styles';

export const Block = styled('div')(({ theme }) => ({
  display: 'grid',
  justifyItems: 'start',
  gap: theme.maker.space.sm,
  paddingBlock: theme.maker.space.xs,
  overflowWrap: 'anywhere',
  '& > button': { minHeight: 44 },
}));

export const Marked = styled('p')(({ theme }) => ({
  ...theme.typography.bodySm,
  display: 'grid',
  gap: 4,
  margin: 0,
  '& > span + span': { color: theme.maker.text.secondary },
}));

export const Form = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.sm,
  width: '100%',
}));

export const Actions = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  gap: theme.maker.space.xs,
  '& > button': { minHeight: 44 },
}));
