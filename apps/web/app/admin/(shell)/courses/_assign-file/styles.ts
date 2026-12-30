'use client';

import { styled } from '@mui/material/styles';

/** The lists of the check. Why a line cannot be used is longer than who it is about. */
export const Lists = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.lg,
  minWidth: 0,
  paddingTop: theme.maker.space.lg,
  borderTop: `1px solid ${theme.maker.border.default}`,
  '@container import (min-width: 560px)': {
    '& ol > li': { gridTemplateColumns: '64px minmax(0, 2fr) minmax(0, 3fr)' },
  },
}));

/** Some sentences in one box, each on a line of its own. */
export const Said = styled('span')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.xs,
}));
