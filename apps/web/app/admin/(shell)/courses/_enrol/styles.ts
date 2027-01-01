'use client';

import { styled, type Theme } from '@mui/material/styles';
import { SHORT_SCREEN } from '@open-lms/maker-ui';

export const Stack = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.sm,
  minWidth: 0,
}));

export const People = styled('ul')(({ theme }) => ({
  listStyle: 'none',
  // Out by a row's inset (Checkbox `row`), so its box lines up with the count and the search.
  margin: `0 -${theme.maker.space.sm}px`,
  padding: 0,
  display: 'grid',
  minWidth: 0,
  overflowWrap: 'anywhere',
  '&:focus': { outline: 'none' },
  '& > li': {
    display: 'flex',
    alignItems: 'center',
    minHeight: 56,
    borderBottom: `1px solid ${theme.maker.border.default}`,
  },
  '& > li:last-of-type': { borderBottom: 0 },
  // A phone on its side leaves the dialog body too little padding to step out into.
  [SHORT_SCREEN]: { margin: 0 },
}));

export const Bar = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: theme.maker.space.xs,
  [theme.breakpoints.down('sm')]: { flexDirection: 'column', alignItems: 'flex-start' },
}));

// The inset of a tertiary button, so its label starts where the count and the list's boxes do.
const outByAnInset = ({ maker }: Theme) => ({
  marginInlineStart: -(maker.space.sm - 2 + maker.borderWidth.default),
});

export const Choices = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  gap: theme.maker.space.xs,
  [theme.breakpoints.down('sm')]: outByAnInset(theme),
}));

/** The way to a group or team, alone on its line at every width. */
export const ToGroup = styled('div')(({ theme }) => ({
  ...outByAnInset(theme),
  [SHORT_SCREEN]: { marginInlineStart: 0 },
}));

export const Text = styled('p')(({ theme }) => ({
  ...theme.typography.bodySm,
  margin: 0,
  color: theme.maker.text.secondary,
}));

/** The lines that say what came of a step, and take the focus with it. */
export const Told = styled('div')({ '&:focus': { outline: 'none' } });

export const Summary = styled('p')(({ theme }) => ({
  ...theme.typography.label,
  margin: 0,
  '&:focus': { outline: 'none' },
}));

export const Reasons = styled('ul')(({ theme }) => ({
  ...theme.typography.bodySm,
  margin: 0,
  paddingInlineStart: theme.maker.space.lg,
  overflowWrap: 'anywhere',
}));
