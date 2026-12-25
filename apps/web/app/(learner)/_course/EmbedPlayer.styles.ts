'use client';

import { styled } from '@mui/material/styles';
import { ContentFrame, frameCorner } from '../../_ui/ContentFrame';

export const EmbedFrame = styled(ContentFrame)(({ theme }) => frameCorner(theme));

export const Row = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: theme.maker.space.md,
}));
