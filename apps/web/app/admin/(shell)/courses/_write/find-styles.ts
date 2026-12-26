'use client';

import { styled } from '@mui/material/styles';
import { COARSE, ring, TARGET, TOUCH, WIDE } from './write-styles';

export const FieldRow = styled('div')({
  display: 'flex',
  flex: '1 0 100%',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: 6,
});

export const Told = styled('span')(({ theme }) => ({
  ...theme.typography.bodySm,
  minWidth: 74,
  textAlign: 'center',
  color: theme.maker.text.secondary,
}));

export const WordCount = styled('span')(({ theme }) => ({
  ...theme.typography.bodySm,
  marginInlineStart: 'auto',
  paddingInline: 8,
  whiteSpace: 'nowrap',
  color: theme.maker.text.secondary,
  // In the room beside "More tools", so it needs no line of its own.
  [WIDE]: { position: 'absolute', insetInlineEnd: 5 + TARGET, top: 5, lineHeight: `${TARGET}px` },
}));

export const SymbolHint = styled('span')(({ theme }) => ({
  ...theme.typography.bodySm,
  flexBasis: '100%',
  '&:empty': { display: 'none' },
}));

export const Symbols = styled('div')({
  display: 'flex',
  flex: '1 1 0',
  flexWrap: 'wrap',
  gap: 2,
  maxHeight: 200,
  overflowY: 'auto',
});

export const Sign = styled('button')(({ theme }) => ({
  width: TARGET,
  height: TARGET,
  padding: 0,
  border: 0,
  borderRadius: 8,
  background: 'transparent',
  color: theme.maker.text.primary,
  fontFamily: 'inherit',
  fontSize: 18,
  cursor: 'pointer',
  '&:hover': { background: theme.maker.surface.overlay },
  ...ring(theme),
  [COARSE]: { width: TOUCH, height: TOUCH },
}));

export const Preview = styled('div')(({ theme }) => ({
  flex: '1 0 100%',
  padding: '10px 12px',
  overflowX: 'auto',
  borderTop: `1px solid ${theme.maker.border.default}`,
  fontSize: 20,
  textAlign: 'center',
  color: theme.maker.text.primary,
}));

/** Under the empty line, where its menu opens over it. */
export const Starts = styled('div')(({ theme }) => ({
  ...theme.typography.bodySm,
  position: 'absolute',
  insetInline: 0,
  top: 64,
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: '4px 8px',
  color: theme.maker.text.secondary,
}));
