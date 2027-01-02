'use client';

import { styled } from '@mui/material/styles';

export const Parts = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.md,
  minWidth: 0,
}));

export const Fields = styled('form')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.md,
  minWidth: 0,
}));

export const Row = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  gap: theme.maker.space.xs,
}));

export const Line = styled('p')(({ theme }) => ({
  ...theme.typography.body,
  margin: 0,
  color: theme.maker.text.primary,
  overflowWrap: 'anywhere',
  whiteSpace: 'pre-line',
}));

export const Quiet = styled(Line)(({ theme }) => ({
  ...theme.typography.bodySm,
  color: theme.maker.text.secondary,
}));

export const Heading = styled('h3')(({ theme }) => ({
  ...theme.typography.cardTitle,
  margin: 0,
  color: theme.maker.text.primary,
}));

export const Entries = styled('ol')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.md,
  margin: 0,
  padding: 0,
  listStyle: 'none',
  minWidth: 0,
}));
