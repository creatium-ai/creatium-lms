'use client';

import { styled } from '@mui/material/styles';
import { Meter } from '@open-lms/maker-ui';
import { FILL, GLASS_EDGE, ON_FILL, TEAL } from '../_course/tones';

/** Room supplies its own dark surface for light text, and a frame is a surface already. */
export const Card = styled('section')(({ theme }) => ({
  boxSizing: 'border-box',
  minWidth: 0,
  padding: theme.maker.space.xl,
  color: theme.maker.text.primary,
  background: `var(--survey-glass, ${theme.palette.common.white})`,
  border: `var(--survey-edge, ${GLASS_EDGE})`,
  borderRadius: 'var(--corner, 16px)',
  '&[data-framed]': { background: 'none', border: 0, borderRadius: 0 },
  '& > *': { maxWidth: 640, marginInline: 'auto' },
  '& [role="radio"]:not([aria-disabled="true"]) > [aria-hidden="true"]': {
    background: 'transparent',
    boxShadow: `inset 0 0 0 1px ${TEAL}`,
  },
  '& [role="radio"][aria-checked="true"]:not([aria-disabled="true"]) > [aria-hidden="true"]': {
    background: FILL,
    boxShadow: 'none',
    '&::after': { background: ON_FILL },
  },
  '& input:not(:checked):not(:disabled) + [data-checkbox-box]': {
    background: 'transparent',
    boxShadow: `inset 0 0 0 1px ${TEAL}`,
  },
  '& input:checked:not(:disabled) + [data-checkbox-box]': { background: FILL, color: ON_FILL },
  [theme.breakpoints.down('sm')]: { padding: theme.maker.space.lg },
}));

export const Form = styled('form')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr)',
  gap: theme.maker.space.lg,
  overflowWrap: 'anywhere',
}));

/** The question itself, above the answers and above the results. */
export const Asked = styled('span')(({ theme }) => ({
  ...theme.typography.sectionTitle,
  color: TEAL,
}));

export const Several = styled('fieldset')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.md,
  minWidth: 0,
  margin: 0,
  padding: 0,
  border: 0,
  '& legend': { ...theme.typography.sectionTitle, padding: 0, color: TEAL },
  '& > p': { ...theme.typography.bodySm, margin: 0, color: theme.maker.text.secondary },
}));

export const Quiet = styled('p')(({ theme }) => ({
  ...theme.typography.bodySm,
  margin: 0,
  color: theme.maker.text.secondary,
}));

export const Thanks = styled('p')(({ theme }) => ({
  ...theme.typography.body,
  margin: 0,
}));

export const Buttons = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  gap: theme.maker.space.sm,
  '& > button': { borderRadius: theme.maker.corner.controlMd },
  [theme.breakpoints.down('sm')]: { '& > button': { flex: 1 } },
}));

export const Bars = styled('dl')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.md,
  margin: 0,
  '& > div': {
    ...theme.typography.body,
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr) auto',
    columnGap: theme.maker.space.md,
    rowGap: theme.maker.space.xs,
    alignItems: 'end',
  },
  '& dd': { margin: 0, fontVariantNumeric: 'tabular-nums' },
}));

export const Bar = styled(Meter)({
  gridColumn: '1 / -1',
  background: `color-mix(in srgb, ${TEAL} 16%, transparent)`,
  '& > i': { background: FILL },
});

export const Yours = styled('span')(({ theme }) => ({
  ...theme.typography.bodySm,
  color: theme.maker.text.secondary,
}));

export const Picked = styled('ul')(({ theme }) => ({
  ...theme.typography.body,
  display: 'grid',
  gap: theme.maker.space.xs,
  margin: 0,
  padding: 0,
  listStyle: 'none',
}));
