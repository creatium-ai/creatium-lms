'use client';

import { styled } from '@mui/material/styles';

/** The modules of the other course, each with its lessons under it. */
export const Modules = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.sm,
  minWidth: 0,
}));

export const Module = styled('div')(({ theme }) => ({
  minWidth: 0,
  padding: theme.maker.space.sm,
  border: `1px solid ${theme.maker.border.default}`,
  borderRadius: theme.maker.corner.controlLg,
  background: theme.maker.surface.actionSecondary,
  overflowWrap: 'anywhere',
}));

export const Lessons = styled('ul')(({ theme }) => ({
  listStyle: 'none',
  display: 'grid',
  gap: theme.maker.space.xs,
  margin: 0,
  padding: 0,
  minWidth: 0,
  // Under the name of the module, not under its box.
  '[data-under] > &': {
    marginTop: theme.maker.space.xs,
    paddingInlineStart: theme.maker.space.lg,
  },
}));
