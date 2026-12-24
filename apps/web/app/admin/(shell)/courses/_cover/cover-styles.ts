'use client';

import { styled } from '@mui/material/styles';
import { SHORT_SCREEN } from '@open-lms/maker-ui';

const BESIDE = 'auto minmax(0, 340px)';
const BIG = 240;
const BIG_ON_PHONE = 180;

/** The picture above its choices, or beside them where the picker is wide. */
export const Picker = styled('div')(({ theme }) => ({
  display: 'grid',
  justifyItems: 'center',
  gap: theme.maker.space.md,
  minWidth: 0,
  '&[data-wide]': {
    gridTemplateColumns: BESIDE,
    alignItems: 'center',
    justifyContent: 'start',
    gap: theme.maker.space.lg,
  },
  [theme.breakpoints.between('sm', 'md')]: {
    gridTemplateColumns: BESIDE,
    alignItems: 'center',
    justifyContent: 'start',
    gap: theme.maker.space.lg,
  },
  [SHORT_SCREEN]: {
    gridTemplateColumns: BESIDE,
    alignItems: 'center',
    justifyContent: 'start',
    gap: theme.maker.space.lg,
  },
  [theme.breakpoints.down('sm')]: {
    '&, &[data-wide]': {
      gridTemplateColumns: 'minmax(0, 1fr)',
      justifyContent: 'stretch',
      gap: theme.maker.space.md,
    },
  },
}));

/** Always a square: a picture of any other shape is cut around its middle. */
export const Big = styled('img')(({ theme }) => ({
  display: 'block',
  width: BIG,
  maxWidth: '100%',
  aspectRatio: '1 / 1',
  objectFit: 'cover',
  borderRadius: 16,
  [theme.breakpoints.down('sm')]: { width: BIG_ON_PHONE },
  [SHORT_SCREEN]: { width: BIG_ON_PHONE },
}));

export const Choose = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.sm,
  width: '100%',
  minWidth: 0,
  '& > button': { width: '100%', minHeight: 44 },
  // Always there for a screen reader, but it takes no room until it says something.
  '& > [aria-live]:empty': { position: 'absolute' },
}));

export const Choices = styled('fieldset')({ minWidth: 0, margin: 0, padding: 0, border: 0 });

export const Title = styled('legend')(({ theme }) => ({
  ...theme.typography.subtitle1,
  padding: 0,
  marginBottom: theme.maker.space.sm,
  color: theme.maker.scale.teal['700'],
}));

export const Row = styled('div')({
  display: 'grid',
  gridTemplateColumns: 'repeat(4, minmax(0, 68px))',
  gap: 10,
  '&[data-own]': { gridTemplateColumns: 'repeat(5, minmax(0, 68px))', gap: 8 },
});

/** One small picture. The radio button is over all of it, unseen, so a press anywhere picks it. */
export const Choice = styled('label')(({ theme }) => ({
  position: 'relative',
  display: 'block',
  aspectRatio: '1 / 1',
  borderRadius: 14,
  cursor: 'pointer',
  '& > input': {
    position: 'absolute',
    inset: 0,
    width: '100%',
    height: '100%',
    margin: 0,
    opacity: 0,
    cursor: 'inherit',
  },
  '& > img': {
    display: 'block',
    width: '100%',
    height: '100%',
    objectFit: 'cover',
    borderRadius: 'inherit',
  },
  '&:has(:checked)': {
    outline: `3px solid ${theme.maker.scale.gold['500']}`,
    outlineOffset: 2,
  },
  '&:has(:focus-visible)': {
    outline: `3px solid ${theme.maker.border.focused}`,
    outlineOffset: 2,
  },
  '&:has(:disabled)': { cursor: 'default', opacity: 0.6 },
}));
