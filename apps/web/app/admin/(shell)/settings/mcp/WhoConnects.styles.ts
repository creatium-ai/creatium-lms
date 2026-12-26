'use client';

import { styled } from '@mui/material/styles';

/** The tile of a role, and the space between it and the role's name. */
const TILE = 32;
const GAP = 16;

export const Table = styled('div')(({ theme }) => ({
  ...theme.typography.bodySm,
  padding: `${theme.maker.space.xs}px ${theme.maker.space.lg}px`,
  [theme.breakpoints.down('sm')]: { paddingInline: theme.maker.space.md },
}));

const Row = styled('div')(({ theme }) => ({
  display: 'grid',
  alignItems: 'center',
  gridTemplateColumns: '1.35fr 1.1fr 1.25fr',
  columnGap: GAP,
  borderTop: `1px solid ${theme.maker.border.default}`,
  '& > *': { textWrap: 'balance' },
}));

export const Head = styled(Row)(({ theme }) => ({
  ...theme.typography.caption,
  paddingBlock: 10,
  borderTop: 0,
  color: theme.maker.text.secondary,
  '& > :first-of-type': { paddingInlineStart: TILE + GAP },
  // Under each other the cells speak for themselves; the headings stay for a screen reader.
  [theme.breakpoints.down('sm')]: {
    position: 'absolute',
    width: 1,
    height: 1,
    padding: 0,
    overflow: 'hidden',
    clipPath: 'inset(50%)',
    whiteSpace: 'nowrap',
  },
}));

export const Role = styled(Row)(({ theme }) => ({
  paddingBlock: 14,
  [theme.breakpoints.down('sm')]: {
    gridTemplateColumns: 'minmax(0, 1fr)',
    '&:nth-of-type(2)': { borderTop: 0 },
    '& > :not(:first-of-type)': { paddingInlineStart: TILE + GAP },
  },
}));

export const Who = styled('div')(({ theme }) => ({
  ...theme.typography.label,
  display: 'grid',
  gridTemplateColumns: `${TILE}px minmax(0, 1fr)`,
  alignItems: 'center',
  columnGap: GAP,
  color: theme.maker.text.primary,
}));

export const Where = styled('div')(({ theme }) => ({ color: theme.maker.text.primary }));

export const Asks = styled('div')(({ theme }) => ({ color: theme.maker.text.secondary }));
