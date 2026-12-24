'use client';

import { styled } from '@mui/material/styles';
import { Card } from '../../../_ui/parts';

/** What can be switched, close together. The first card's switch stays beside its title. */
export const Access = styled('div')({
  display: 'grid',
  gap: 14,
  minWidth: 0,
  '& > section > :first-child > :first-child': { flexBasis: 160 },
});

export const Tools = styled('div')({
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 360px), 1fr))',
  gap: 14,
  minWidth: 0,
});

export const ToolCard = styled(Card)({
  display: 'flex',
  alignItems: 'center',
  gap: 18,
  padding: 20,
});

// White in every theme: the marks are drawn for a white ground.
export const Tile = styled('span')(({ theme }) => ({
  display: 'grid',
  flex: 'none',
  placeItems: 'center',
  width: 52,
  height: 52,
  backgroundColor: theme.palette.common.white,
  borderRadius: 12,
}));

export const Text = styled('div')({ flex: '1 1 0', minWidth: 0, overflowWrap: 'anywhere' });

export const Name = styled('h2')(({ theme }) => ({
  ...theme.typography.label,
  margin: 0,
  fontSize: 18,
  lineHeight: 1.35,
  color: theme.maker.scale.teal['700'],
}));

export const Small = styled('p')(({ theme }) => ({
  ...theme.typography.bodySm,
  margin: `${theme.maker.space.xxs}px 0 0`,
  color: theme.maker.text.secondary,
}));

export const Toggle = styled('div')(({ theme }) => ({
  display: 'flex',
  flex: 'none',
  alignItems: 'center',
  gap: theme.maker.space.sm,
  ...theme.typography.bodySm,
}));
