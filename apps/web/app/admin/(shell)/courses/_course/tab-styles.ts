'use client';

import { styled } from '@mui/material/styles';

/** The tabs as words on a line, with the open one underlined, in place of the usual track. */
export const Row = styled('div')(({ theme }) => {
  const { maker, typography, breakpoints } = theme;
  return {
    minWidth: 0,
    borderBottom: `1px solid ${maker.border.default}`,
    '&& [role="tablist"]': {
      gap: 32,
      width: 'auto',
      margin: '0 0 -1px',
      padding: 0,
      borderRadius: 0,
      background: 'none',
      [breakpoints.down('sm')]: { gap: 28 },
    },
    '&& [role="tab"]': {
      ...typography.body,
      flex: 'none',
      height: 46,
      padding: '0 2px',
      borderBottom: '2px solid transparent',
      borderRadius: 0,
      background: 'none',
      boxShadow: 'none',
      color: maker.text.secondary,
      fontSize: 16,
      fontWeight: typography.fontWeightMedium,
      '& > span': { color: 'inherit' },
      '&:hover': { color: maker.scale.teal['700'] },
      '&:focus-visible': { outlineOffset: -4 },
      [breakpoints.down('sm')]: { height: 40, fontSize: 14 },
    },
    '&& [role="tab"][aria-selected="true"]': {
      paddingInline: 2,
      borderBottomColor: maker.scale.teal['700'],
      color: maker.scale.teal['700'],
    },
  };
});

export const Panel = styled('div')(({ theme }) => ({
  minWidth: 0,
  paddingTop: 32,
  borderRadius: theme.maker.corner.controlSm,
  '&[hidden]': { display: 'none' },
  '&:focus-visible': { outline: `2px solid ${theme.maker.border.focused}`, outlineOffset: 4 },
  [theme.breakpoints.down('md')]: { paddingTop: 22 },
  [theme.breakpoints.down('sm')]: {
    paddingTop: 16,
    '& .MuiCard-root': { padding: '16px 18px', borderRadius: 20 },
    '& .MuiCard-root h2': { fontSize: 18, lineHeight: 1.3 },
  },
}));
