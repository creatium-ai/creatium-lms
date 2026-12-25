'use client';

import { styled } from '@mui/material/styles';
import { touchArea } from '../../../_ui/touch';

const LINE = 24;
/** As wide as the longest score, so a lesson makes no column of a table wider. */
const LESSON_WIDTH = 140;

export const Line = styled('span')(({ theme }) => ({
  display: 'inline-flex',
  alignItems: 'center',
  gap: theme.maker.space.xs,
  fontVariantNumeric: 'tabular-nums',
}));

/** A long name goes on in more lines, also in a table that keeps its other cells on one. */
export const Lesson = styled('span')(({ theme }) => ({
  ...theme.typography.bodySm,
  display: 'block',
  maxWidth: LESSON_WIDTH,
  whiteSpace: 'normal',
  overflowWrap: 'anywhere',
  color: theme.maker.text.secondary,
}));

/** The dialog scrolls its content. A table alone would shrink to the dialog and hide its last rows. */
export const FullHeight = styled('div')({ minHeight: 'max-content', minWidth: 0 });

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
