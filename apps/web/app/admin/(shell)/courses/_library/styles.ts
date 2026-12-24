'use client';

import { styled } from '@mui/material/styles';
import { ShellLink } from '../../../_ui/parts';

export const ShowAll = styled('div')({ display: 'grid', justifyItems: 'center' });

/** The quiet way to the courses that open one thing of their own. */
export const Own = styled(ShellLink)(({ theme }) => ({
  ...theme.typography.bodySm,
  display: 'inline-flex',
  alignItems: 'center',
  justifySelf: 'start',
  minHeight: 32,
  marginTop: -20,
  color: theme.maker.text.secondary,
  textUnderlineOffset: 3,
  '&:hover': { color: theme.maker.text.primary },
  '&:focus-visible': { outline: `2px solid ${theme.maker.border.focused}`, outlineOffset: 2 },
  '@media (pointer: coarse)': { minHeight: 44 },
  [theme.breakpoints.down('md')]: { marginTop: -12 },
}));
