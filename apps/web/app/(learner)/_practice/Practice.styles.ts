'use client';

import { styled } from '@mui/material/styles';

export { ContentFrame as Frame } from '../../_ui/ContentFrame';

export const Stage = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.md,
  minWidth: 0,
}));

export const Bar = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: theme.maker.space.sm,
}));

/** What can be done about a result, under the words that say why. */
export const Steps = styled('span')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  columnGap: theme.maker.space.md,
  marginTop: theme.maker.space.xs,
}));

export const Outcome = styled('p')(({ theme }) => ({
  ...theme.typography.body,
  margin: 0,
  color: theme.maker.text.primary,
}));
