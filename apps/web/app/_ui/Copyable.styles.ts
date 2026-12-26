'use client';

import { styled } from '@mui/material/styles';

/** A value to copy: its name, then the value as a field would show it, with the button beside. */
export const CopyBox = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.xs,
  minWidth: 0,
}));

export const CopyLabel = styled('span')(({ theme }) => ({
  ...theme.typography.label,
  color: theme.maker.text.primary,
}));

export const CopyLine = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: theme.maker.space.xs,
  minWidth: 0,
}));

export const CopyValue = styled('code')(({ theme }) => ({
  ...theme.typography.body,
  flex: '1 1 200px',
  minWidth: 0,
  padding: '10px 16px',
  border: `1px solid ${theme.maker.border.input}`,
  borderRadius: theme.maker.input.radius.input,
  background: theme.maker.scale.paper.white,
  color: theme.maker.text.primary,
  overflowWrap: 'anywhere',
}));

export const Failed = styled('p')(({ theme }) => ({
  ...theme.typography.bodySm,
  margin: 0,
  color: theme.maker.text.secondary,
}));
