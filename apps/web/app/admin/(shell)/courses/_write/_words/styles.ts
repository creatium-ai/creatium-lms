'use client';

import { styled } from '@mui/material/styles';

export const Field = styled('div')({ display: 'grid', gap: 6, minWidth: 0 });

export const Label = styled('span')(({ theme }) => ({
  ...theme.typography.fieldLabel,
  color: theme.maker.input.color.label,
}));

export const Hint = styled('p')(({ theme }) => ({
  ...theme.typography.fieldHelper,
  margin: 0,
  color: theme.maker.input.color.helper,
}));

export const Wrong = styled('p')(({ theme }) => ({
  ...theme.typography.bodySm,
  margin: 0,
  color: theme.maker.status.error.fg,
}));

export const Notes = styled('div')(({ theme }) => ({
  ...theme.typography.bodySm,
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: '2px 12px',
  color: theme.maker.text.secondary,
  '&:empty': { display: 'none' },
}));

export const Box = styled('div')(({ theme }) => ({
  minWidth: 0,
  minHeight: 320,
  border: `1px solid ${theme.maker.border.default}`,
  borderRadius: theme.maker.corner.container,
  background: theme.maker.surface.card,
  '&:focus-within': { borderColor: theme.maker.border.focused },
  '&[data-invalid]': { borderColor: theme.maker.border.danger },
}));

export const Top = styled('div')(({ theme }) => ({
  position: 'relative',
  zIndex: 2,
  paddingInline: theme.maker.space.xs,
  borderBottom: `1px solid ${theme.maker.border.default}`,
}));

/** A long text scrolls under its tools, so they stay at hand. */
export const Scroll = styled('div')(({ theme }) => ({
  '--words-height': '240px',
  '--add-room': '0px',
  maxHeight: '60dvh',
  overflowY: 'auto',
  padding: theme.maker.space.md,
  cursor: 'text',
}));
