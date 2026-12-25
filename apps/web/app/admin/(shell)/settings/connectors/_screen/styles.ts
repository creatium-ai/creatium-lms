'use client';

import { styled } from '@mui/material/styles';
import { Card } from '../../../../_ui/parts';

const TWO_COLUMNS = '@container sources (min-width: 720px)';
const NARROW = '@container sources (max-width: 479.95px)';
// Room for the longest word of a name beside its button.
const NARROWEST = '@container sources (max-width: 300px)';

/** What to do at the provider first. */
export const Steps = styled('div')({
  display: 'flex',
  flexWrap: 'wrap',
  gap: 10,
  alignItems: 'center',
});

export const Frame = styled('div')({ container: 'sources / inline-size', minWidth: 0 });

export const Grid = styled('ul')({
  display: 'grid',
  gap: 14,
  margin: 0,
  padding: 0,
  listStyle: 'none',
  [TWO_COLUMNS]: { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' },
});

export const Item = styled('li')({ display: 'grid', gap: 8, minWidth: 0 });

export const AppCard = styled(Card)({
  display: 'flex',
  alignItems: 'center',
  gap: 18,
  padding: 20,
  [NARROW]: { gap: 14, padding: 14 },
  [NARROWEST]: { gap: 10, padding: 12 },
});

// White in every theme: the marks are drawn for a white ground.
export const Tile = styled('span')(({ theme }) => ({
  display: 'grid',
  flex: 'none',
  placeItems: 'center',
  width: 52,
  height: 52,
  backgroundColor: theme.palette.common.white,
  borderRadius: 16,
  [NARROWEST]: { width: 44, height: 44 },
}));

export const Text = styled('div')({
  display: 'grid',
  flex: '1 1 0',
  gap: 2,
  minWidth: 0,
  overflowWrap: 'anywhere',
});

export const Name = styled('span')(({ theme }) => ({
  ...theme.typography.label,
  fontSize: 18,
  lineHeight: 1.35,
  color: theme.maker.scale.teal['700'],
}));

/** A phone has room for the name and the button; the form says the rest. */
export const Reads = styled('span')(({ theme }) => ({
  ...theme.typography.bodySm,
  fontSize: 15,
  lineHeight: 1.45,
  color: theme.maker.text.secondary,
  [NARROW]: { display: 'none' },
}));

export const Facts = styled('span')(({ theme }) => ({
  ...theme.typography.bodySm,
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: `${theme.maker.space.xxs}px ${theme.maker.space.sm}px`,
  marginTop: theme.maker.space.xxs,
  color: theme.maker.text.secondary,
}));
