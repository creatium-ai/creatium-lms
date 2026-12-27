'use client';

import { styled } from '@mui/material/styles';
import { fullCopyOnPhone } from './ConnectSteps.styles';

export const Body = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.lg,
  minWidth: 0,
}));

export const Link = styled('div')(({ theme }) => fullCopyOnPhone(theme));
