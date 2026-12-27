'use client';

import { styled } from '@mui/material/styles';
import { SHORT_SCREEN } from '@open-lms/maker-ui';
import { touchArea } from '../../../_ui/touch';

const CIRCLE = 28;
const DRAWN = 40;
// Under this the longest name would reach the close button.
const NO_ROOM = '@media (max-width: 389.95px)';

const UNSEEN = {
  position: 'absolute',
  width: 1,
  height: 1,
  overflow: 'hidden',
  clipPath: 'inset(50%)',
} as const;

export const Nav = styled('nav')({ minWidth: 0 });

export const Wide = styled('ol')(({ theme }) => ({
  listStyle: 'none',
  margin: 0,
  padding: 0,
  display: 'flex',
  justifyContent: 'center',
  alignItems: 'center',
  '& > li': { display: 'flex', alignItems: 'center' },
  '& > li + li::before': {
    content: '""',
    width: 'clamp(8px, 1.6vw, 20px)',
  },
  [theme.breakpoints.down('md')]: { justifyContent: 'flex-start', paddingRight: 56 },
  [SHORT_SCREEN]: { display: 'none' },
}));

export const StepButton = styled('button')(({ theme }) => ({
  ...theme.typography.label,
  ...touchArea(DRAWN),
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  minHeight: DRAWN,
  padding: '0 6px',
  border: 0,
  background: 'none',
  color: theme.maker.text.secondary,
  whiteSpace: 'nowrap',
  cursor: 'pointer',
  borderRadius: 10,
  '& > span': {
    display: 'grid',
    placeItems: 'center',
    boxSizing: 'border-box',
    width: CIRCLE,
    height: CIRCLE,
    borderRadius: 7,
    background: theme.maker.scale.gold['100'],
    color: theme.maker.scale.gold['800'],
  },
  '&[data-skipped] > span': {
    border: `1.5px solid ${theme.maker.scale.gold['600']}`,
    background: theme.maker.surface.overlay,
  },
  '&[aria-current]': {
    paddingRight: 16,
    background: theme.maker.surface.action,
    color: theme.maker.scale.paper['50'],
    fontWeight: 600,
  },
  '&[aria-current] > span': { background: theme.maker.surface.overlay },
  '&:not([aria-current]):hover': { color: theme.maker.scale.teal['700'] },
  '&:focus-visible': { outline: `2px solid ${theme.maker.border.focused}`, outlineOffset: 2 },
}));

/** A phone has room for the name of the step someone is on; the others keep theirs unseen. */
export const StepName = styled('b')(({ theme }) => ({
  fontWeight: 'inherit',
  [theme.breakpoints.down('md')]: {
    '*:not([aria-current]) > &': UNSEEN,
  },
}));

export const NameEnd = styled('span')({ [NO_ROOM]: UNSEEN });

export const Narrow = styled('div')(({ theme }) => ({
  display: 'none',
  gap: theme.maker.space.sm,
  minWidth: 0,
  '& > p': {
    ...theme.typography.bodySm,
    display: 'flex',
    justifyContent: 'space-between',
    gap: theme.maker.space.sm,
    margin: 0,
    color: theme.maker.text.secondary,
  },
  '& > p > span': { flexShrink: 0 },
  '& b': { ...theme.typography.label, minWidth: 0, color: theme.maker.scale.teal['700'] },
  [SHORT_SCREEN]: { display: 'grid', gap: theme.maker.space.xs },
}));

export const Bars = styled('span')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'repeat(3, 1fr)',
  gap: 6,
  '& > i': { height: 4, borderRadius: 2, background: theme.maker.surface.muted },
  '& > i[data-reached]': { background: theme.maker.surface.action },
}));
