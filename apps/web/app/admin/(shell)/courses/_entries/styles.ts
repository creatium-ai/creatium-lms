'use client';

import { styled } from '@mui/material/styles';

const ONE_COLUMN = 'minmax(0, 1fr)';

export const Stack = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: ONE_COLUMN,
  gap: theme.maker.space.md,
  '&[aria-busy="true"]': { opacity: 0.6 },
  '& > :empty': { display: 'none' },
}));

export const Quiet = styled('p')(({ theme }) => ({
  ...theme.typography.body,
  margin: 0,
  color: theme.maker.text.secondary,
}));

export const Said = styled(Quiet)({ '&:focus': { outline: 'none' } });

export const List = styled('ul')({ listStyle: 'none', margin: 0, padding: 0 });

export const Entry = styled('li')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: ONE_COLUMN,
  gap: theme.maker.space.sm,
  padding: `${theme.maker.space.md} 0`,
  borderTop: `1px solid ${theme.maker.border.default}`,
}));

export const Who = styled('h3')(({ theme }) => ({
  ...theme.typography.label,
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'baseline',
  gap: theme.maker.space.sm,
  margin: 0,
  overflowWrap: 'anywhere',
  color: theme.maker.text.primary,
  '& > span': { ...theme.typography.bodySm, color: theme.maker.text.secondary },
}));

/** What was filled in, with the writer's own line breaks. */
export const Answers = styled('dl')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: ONE_COLUMN,
  gap: theme.maker.space.sm,
  margin: 0,
  '& dt': { ...theme.typography.bodySm, color: theme.maker.text.secondary },
  '& dd': {
    ...theme.typography.body,
    margin: 0,
    whiteSpace: 'pre-wrap',
    overflowWrap: 'anywhere',
    color: theme.maker.text.primary,
  },
  '& a': { color: theme.maker.text.link },
}));

export const Buttons = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  gap: theme.maker.space.sm,
}));
