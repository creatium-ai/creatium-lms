'use client';

import { styled } from '@mui/material/styles';
import { touchArea } from '../../../_ui/touch';

const LINE = 24;

export const Line = styled('span')(({ theme }) => ({
  display: 'inline-flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: theme.maker.space.xs,
  fontVariantNumeric: 'tabular-nums',
}));

/** As tall as a line of text, so a row with several scores stands as high as the others. */
export const Open = styled('button')(({ theme }) => ({
  ...touchArea(LINE),
  minHeight: LINE,
  padding: 0,
  border: 0,
  borderRadius: theme.maker.corner.controlSm,
  background: 'none',
  font: 'inherit',
  color: theme.maker.text.link,
  textDecoration: 'underline',
  textUnderlineOffset: 3,
  whiteSpace: 'nowrap',
  cursor: 'pointer',
  '&:focus-visible': { outline: `2px solid ${theme.maker.border.focused}`, outlineOffset: 2 },
}));
