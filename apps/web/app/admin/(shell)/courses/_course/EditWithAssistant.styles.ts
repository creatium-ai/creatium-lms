'use client';

import { styled } from '@mui/material/styles';
import { EditButton } from '../_outline/details-styles';

export const Way = styled(EditButton)(({ theme }) => ({
  display: 'inline-flex',
  alignItems: 'center',
  gap: theme.maker.space.xs,
  textAlign: 'start',
  '& > svg': { flex: 'none' },
}));
