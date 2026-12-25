'use client';

import { styled } from '@mui/material/styles';

/** Team, period and export: in a row, or one under the other where a phone has no room. */
export const Controls = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: theme.maker.space.sm,
  minWidth: 0,
  '& [role="tablist"][role]': { gap: 8, padding: 0, border: 0, background: 'none' },
  '& [role="tab"][role]': {
    border: `1px solid ${theme.maker.border.bold}`,
    borderRadius: 999,
    background: theme.maker.surface.card,
  },
  '& [role="tab"][aria-selected="true"]': {
    borderColor: theme.maker.surface.action,
    background: theme.maker.surface.action,
    color: theme.maker.text.onAction,
  },
  // The period leads; which team, and the file of it, are at the other end.
  '& > [data-part="period"]': { marginRight: 'auto' },
  // The team gives way where there is little room, so the file stays on its line.
  '& > [data-part="team"]': { flex: '1 1 120px', maxWidth: 200 },
  // On a phone they come first, at the two ends of one line.
  [theme.breakpoints.down('sm')]: {
    justifyContent: 'space-between',
    '& > [data-part="period"]': { order: 1, flex: '1 1 100%', minWidth: 0 },
  },
}));

export const TeamField = styled('div')({
  flex: '0 1 200px',
  minWidth: 120,
  '& button': { borderRadius: 10 },
});

/** As high as its line, with room for the longer word it has while a file is made. */
export const ExportField = styled('div')(({ theme }) => ({
  display: 'flex',
  alignSelf: 'stretch',
  '& > button': { minWidth: 132, minHeight: theme.maker.controlHeight.md, height: 'auto' },
}));
