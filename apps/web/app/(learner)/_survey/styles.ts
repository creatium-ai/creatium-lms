'use client';

import { styled } from '@mui/material/styles';
import { FILL, GLASS_EDGE, ON_FILL, TEAL } from '../_course/tones';

const STAR = 44;

/** Room supplies its own dark surface for light text. */
export const Root = styled('section')(({ theme }) => ({
  boxSizing: 'border-box',
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr)',
  gap: theme.maker.space.lg,
  width: '100%',
  minWidth: 0,
  padding: theme.maker.space.lg,
  textAlign: 'start',
  color: theme.maker.text.primary,
  background: `var(--survey-glass, ${theme.palette.common.white})`,
  border: `var(--survey-edge, ${GLASS_EDGE})`,
  borderRadius: 'var(--corner, 18px)',
  '& [role="radio"]:not([aria-disabled="true"]) > [aria-hidden="true"]': {
    background: 'transparent',
    boxShadow: `inset 0 0 0 1px ${TEAL}`,
  },
  '& [role="radio"][aria-checked="true"]:not([aria-disabled="true"]) > [aria-hidden="true"]': {
    background: FILL,
    boxShadow: 'none',
    '&::after': { background: ON_FILL },
  },
  [theme.breakpoints.down('sm')]: { padding: theme.maker.space.md },
}));

export const Title = styled('h2')(({ theme }) => ({
  ...theme.typography.sectionTitle,
  margin: 0,
  color: TEAL,
}));

export const Question = styled('fieldset')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.xs,
  minWidth: 0,
  margin: 0,
  padding: 0,
  border: 0,
  '& legend': {
    ...theme.typography.label,
    color: TEAL,
    padding: 0,
    marginBottom: theme.maker.space.xs,
    overflowWrap: 'anywhere',
  },
}));

/** Shared input labels normally sit on a light form. Use the lesson's text on glass. */
export const Prompt = styled('span')({ color: TEAL });

export const StarRow = styled('div')({ display: 'flex', marginInlineStart: -10 });

export const Star = styled('label')(({ theme }) => ({
  position: 'relative',
  display: 'grid',
  placeItems: 'center',
  width: STAR,
  height: STAR,
  color: TEAL,
  cursor: 'pointer',
  borderRadius: theme.maker.corner.controlXs,
  '& input': { position: 'absolute', inset: 0, margin: 0, opacity: 0, cursor: 'inherit' },
  '& svg': { fill: 'none', stroke: 'currentcolor', strokeWidth: 1.5, strokeLinejoin: 'round' },
  '&[data-on] svg': { fill: FILL, stroke: FILL },
  '&:has(input:focus-visible)': { outline: `2px solid ${theme.maker.border.focused}` },
}));

export const Foot = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: theme.maker.space.md,
  '& > p': { ...theme.typography.bodySm, margin: 0, color: theme.maker.text.secondary },
  '& > div': { display: 'flex', gap: theme.maker.space.sm },
  '& > div > button': { borderRadius: theme.maker.corner.controlMd },
  [theme.breakpoints.down('sm')]: {
    '& > div': { width: '100%' },
    '& > div > button': { flex: 1 },
  },
}));

export const Closed = styled('p')(({ theme }) => ({
  ...theme.typography.body,
  margin: 0,
  color: theme.maker.text.secondary,
}));
