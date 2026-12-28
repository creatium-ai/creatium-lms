'use client';

import { styled } from '@mui/material/styles';
import { glass, ring, TARGET, TOUCH } from './write-styles';

/** Beside the line where there is room, and at its start on a phone. */
export const Plus = styled('button')(({ theme }) => ({
  position: 'absolute',
  insetInlineStart: -(TARGET + 12),
  display: 'grid',
  placeItems: 'center',
  width: TARGET,
  height: TARGET,
  marginTop: -TARGET / 2,
  padding: 0,
  border: `1px solid ${theme.maker.scale.gold['200']}`,
  borderRadius: 10,
  background: theme.maker.scale.gold['50'],
  color: theme.maker.scale.teal['700'],
  cursor: 'pointer',
  '&:hover': { background: theme.maker.scale.gold['100'] },
  [theme.breakpoints.down('sm')]: { insetInlineStart: 0 },
}));

export const Menu = styled('div')(({ theme }) => ({
  ...glass(theme),
  position: 'absolute',
  insetInline: 0,
  zIndex: 1,
  display: 'grid',
  gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
  gap: 4,
  padding: 8,
  borderColor: theme.maker.scale.gold['200'],
  borderRadius: 16,
  // Under the bar, which stays over the page while it moves.
  scrollMarginBlock: '140px 16px',
}));

export const Choice = styled('button')(({ theme }) => ({
  ...theme.typography.label,
  display: 'grid',
  justifyItems: 'center',
  gap: 6,
  minWidth: 0,
  minHeight: TOUCH,
  padding: '14px 2px 11px',
  border: 0,
  borderRadius: 10,
  background: 'transparent',
  color: theme.maker.text.primary,
  cursor: 'pointer',
  '& svg': { width: 24, height: 24, color: theme.maker.scale.teal['600'] },
  '&:hover': { background: theme.maker.surface.overlay },
  '&[aria-selected="true"]': { background: theme.maker.scale.gold['100'] },
  ...ring(theme),
}));
