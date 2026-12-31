'use client';

import { styled } from '@mui/material/styles';

export const Fields = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.lg,
  minWidth: 0,
}));

export const Ways = styled('fieldset')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.sm,
  minWidth: 0,
  margin: 0,
  padding: 0,
  border: 0,
  '& legend': {
    ...theme.typography.label,
    padding: 0,
    marginBottom: theme.maker.space.sm,
    color: theme.maker.text.primary,
  },
}));

export const Error = styled('p')(({ theme }) => ({
  ...theme.typography.bodySm,
  margin: 0,
  color: theme.maker.status.error.fg,
}));

export const Note = styled('p')(({ theme }) => ({
  ...theme.typography.bodySm,
  margin: 0,
  color: theme.maker.text.secondary,
}));
