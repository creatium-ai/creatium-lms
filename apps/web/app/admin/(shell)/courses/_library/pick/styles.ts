'use client';

import { alpha, styled } from '@mui/material/styles';
import { Round, Tile as PlainTile } from '../add-styles';

export const Stack = styled('div')(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  gap: theme.maker.space.sm,
  minWidth: 0,
}));

/** The search, the types and, when there are several, the module. They stay where they are. */
export const Tools = styled('div')(({ theme }) => ({
  flex: 'none',
  display: 'flex',
  alignItems: 'flex-end',
  gap: 10,
  '& > *': { flex: '1 1 0', minWidth: 0 },
  '& > :first-child': { flexGrow: 2 },
  [theme.breakpoints.down('sm')]: {
    flexWrap: 'wrap',
    '& > :first-child': { flexBasis: '100%' },
  },
}));

/** What scrolls. The room around it is for the ring of the item that has the focus. */
export const Results = styled('div')(({ theme }) => ({
  flex: '1 1 auto',
  display: 'grid',
  alignContent: 'start',
  gap: theme.maker.space.sm,
  minWidth: 0,
  minHeight: 0,
  margin: '0 -5px',
  padding: '5px 5px 20px',
  overflowY: 'auto',
}));

/** It takes focus when "Show more" goes away, so it has no outline of its own. */
export const Items = styled('ul')(({ theme }) => ({
  listStyle: 'none',
  display: 'grid',
  // Four in a row in a wide window, two or three on a tablet.
  gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
  gap: 12,
  margin: 0,
  padding: 0,
  minWidth: 0,
  '& > li': { minWidth: 0 },
  '&:focus': { outline: 'none' },
  '&[aria-busy="true"]': { opacity: 0.55 },
  [theme.breakpoints.down('sm')]: { gridTemplateColumns: 'minmax(0, 1fr)', gap: 8 },
}));

export const Icon = styled(Round)({ width: 36, height: 36 });

export const Tile = styled(PlainTile)(({ theme }) => {
  const { scale, surface } = theme.maker;
  return {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
    minHeight: 86,
    padding: '10px 12px',
    borderRadius: 16,
    background: alpha(surface.card, 0.6),
    textAlign: 'start',
    '&:disabled': { opacity: 0.55, cursor: 'default' },
    '&[aria-pressed="true"], &[aria-pressed="true"]:hover': {
      borderColor: scale.teal['700'],
      background: alpha(scale.teal['100'], 0.8),
      '& > [data-icon]': { background: scale.teal['700'], color: surface.card },
    },
    [theme.breakpoints.down('sm')]: { gap: 12, minHeight: 60, borderRadius: 14 },
  };
});

export const Words = styled('span')({
  flex: 1,
  display: 'grid',
  gap: 2,
  minWidth: 0,
  overflowWrap: 'anywhere',
});

export const Name = styled('span')(({ theme }) => ({
  ...theme.typography.label,
  display: '-webkit-box',
  overflow: 'hidden',
  color: theme.maker.text.primary,
  lineHeight: 1.3,
  WebkitBoxOrient: 'vertical',
  WebkitLineClamp: 2,
}));

export const Quiet = styled('span')(({ theme }) => ({
  ...theme.typography.bodySm,
  color: theme.maker.text.secondary,
  fontSize: 13,
  fontWeight: 400,
}));

export const Nothing = styled('p')(({ theme }) => ({
  ...theme.typography.bodySm,
  margin: 0,
  padding: '20px 0',
  textAlign: 'center',
  color: theme.maker.text.secondary,
}));
