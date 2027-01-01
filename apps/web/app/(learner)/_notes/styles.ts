'use client';

import { styled } from '@mui/material/styles';
import { GLASS_EDGE, TEAL } from '../_course/tones';
import { Rule } from '../_course/VideoCover.styles';

const ANYWHERE = 'anywhere' as const;

/** Closed it is one line. Its words stay when it is closed again. */
export const Notes = styled(Rule)({ minWidth: 0 });

/** Room supplies its own dark surface for light text, as it does for the questions. */
export const Panel = styled('div')(({ theme }) => ({
  boxSizing: 'border-box',
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr)',
  gap: theme.maker.space.md,
  width: '100%',
  maxWidth: 720,
  padding: theme.maker.space.md,
  textAlign: 'start',
  color: theme.maker.text.primary,
  background: `var(--survey-glass, ${theme.palette.common.white})`,
  border: `var(--survey-edge, ${GLASS_EDGE})`,
  borderRadius: 'var(--corner, 18px)',
}));

export const List = styled('ul')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.md,
  margin: 0,
  padding: 0,
  listStyle: 'none',
}));

/** One note, or the field it is written in. */
export const Note = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr)',
  gap: theme.maker.space.xs,
  minWidth: 0,
  '& textarea': { minHeight: 72 },
}));

export const Words = styled('p')(({ theme }) => ({
  ...theme.typography.body,
  '&&': { margin: 0 },
  color: theme.maker.text.primary,
  whiteSpace: 'pre-wrap',
  overflowWrap: ANYWHERE,
}));

export const Small = styled('p')(({ theme }) => ({
  ...theme.typography.bodySm,
  '&&': { margin: 0 },
  color: theme.maker.text.secondary,
  overflowWrap: ANYWHERE,
}));

export const Row = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: `0 ${theme.maker.space.md}px`,
  // The status is always there, so that it is read out when it changes.
  '& > [role="status"]': { flex: '1 1 auto' },
  '& button': { minHeight: 44 },
}));

/** The moment of the video a note is about. */
export const Moment = styled('button')(({ theme }) => ({
  ...theme.typography.label,
  justifySelf: 'start',
  minHeight: 44,
  padding: 0,
  color: TEAL,
  fontVariantNumeric: 'tabular-nums',
  textDecoration: 'underline',
  textUnderlineOffset: 3,
  background: 'none',
  border: 0,
  borderRadius: theme.maker.corner.controlXs,
  cursor: 'pointer',
  '&:focus-visible': { outline: `2px solid ${theme.maker.border.focused}`, outlineOffset: 2 },
}));
