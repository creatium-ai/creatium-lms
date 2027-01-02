'use client';

import { styled } from '@mui/material/styles';

export const Stack = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.md,
  minWidth: 0,
  '&[aria-busy="true"]': { opacity: 0.6 },
  '& > :empty': { display: 'none' },
}));

export const Quiet = styled('p')(({ theme }) => ({
  ...theme.typography.body,
  margin: 0,
  color: theme.maker.text.secondary,
}));

export const Said = styled(Quiet)({ '&:focus': { outline: 'none' } });

/** The parts of the dialog under each other. */
export const Parts = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.lg,
  minWidth: 0,
}));

export const Version = styled('section')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.sm,
  minWidth: 0,
  paddingBottom: theme.maker.space.lg,
  borderBottom: `1px solid ${theme.maker.border.default}`,
  '& li > a': { color: theme.maker.text.link },
}));

export const Heading = styled('h3')(({ theme }) => ({
  ...theme.typography.label,
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'baseline',
  gap: theme.maker.space.sm,
  margin: 0,
  color: theme.maker.text.primary,
  '& > span': { ...theme.typography.bodySm, color: theme.maker.text.secondary },
}));

/** What somebody wrote, with their own line breaks. */
export const Written = styled('p')(({ theme }) => ({
  ...theme.typography.body,
  margin: 0,
  whiteSpace: 'pre-wrap',
  overflowWrap: 'anywhere',
  color: theme.maker.text.primary,
  '& a': { color: theme.maker.text.link },
}));

export const Answer = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.xs,
  minWidth: 0,
  paddingLeft: theme.maker.space.md,
  borderLeft: `2px solid ${theme.maker.border.default}`,
}));

export const Score = styled('div')({ maxWidth: 200 });
