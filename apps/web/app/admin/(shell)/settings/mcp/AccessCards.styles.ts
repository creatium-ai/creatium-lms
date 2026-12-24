'use client';

import { styled } from '@mui/material/styles';

/** The switches, then how to connect. The first card's switch stays beside its title. */
export const Access = styled('div')({
  display: 'grid',
  gap: 20,
  minWidth: 0,
  '& > section > :first-child': { alignItems: 'center' },
  '& > section > :first-child > :first-child': { flexBasis: 160 },
  // No words follow these switches, so no gap is kept for them and they end where the card does.
  '& label:has(> [role="switch"])': { columnGap: 0 },
});

export const Tools = styled('ul')({ margin: 0, padding: 0, listStyle: 'none' });

export const Tool = styled('li')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: theme.maker.space.md,
  paddingBlock: 14,
  borderTop: `1px solid ${theme.maker.border.default}`,
  '&:last-of-type': { paddingBottom: 0 },
}));

// White in every theme: the marks are drawn for a white ground.
export const Tile = styled('span')(({ theme }) => ({
  display: 'grid',
  flex: 'none',
  placeItems: 'center',
  width: 44,
  height: 44,
  backgroundColor: theme.palette.common.white,
  borderRadius: 14,
}));

export const Name = styled('span')(({ theme }) => ({
  ...theme.typography.label,
  flex: '1 1 0',
  minWidth: 0,
  color: theme.maker.text.primary,
  overflowWrap: 'anywhere',
}));

export const Small = styled('p')(({ theme }) => ({
  ...theme.typography.bodySm,
  margin: `${theme.maker.space.xxs}px 0 0`,
  color: theme.maker.text.secondary,
}));
