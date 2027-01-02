'use client';

import { styled } from '@mui/material/styles';

/** The files of a lesson under each other, with a thin line between them. */
export const Files = styled('ul')(({ theme }) => ({
  margin: 0,
  padding: 0,
  listStyle: 'none',
  borderTop: `1px solid ${theme.maker.border.default}`,
  '& > li': {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.maker.space.md,
    paddingBlock: theme.maker.space.sm,
    borderBottom: `1px solid ${theme.maker.border.default}`,
  },
  '& > li > div': { minWidth: 0 },
  '& > li > button': { flex: 'none' },
}));

export const Name = styled('p')(({ theme }) => ({
  ...theme.typography.body,
  margin: 0,
  color: theme.maker.text.primary,
  overflowWrap: 'anywhere',
}));

export const About = styled('p')(({ theme }) => ({
  ...theme.typography.bodySm,
  margin: 0,
  color: theme.maker.text.secondary,
}));
