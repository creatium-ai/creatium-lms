'use client';

import { styled } from '@mui/material/styles';

export const Stack = styled('div')(({ theme }) => ({
  ...theme.typography.body,
  color: theme.maker.text.primary,
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr)',
  gap: theme.maker.space.md,
}));

export const Row = styled('div')({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  flexWrap: 'wrap',
  gap: 8,
  overflowWrap: 'anywhere',
  '& > div': { minWidth: 0 },
});

export const Help = styled('div')(({ theme }) => ({
  ...theme.typography.bodySm,
  color: theme.maker.text.secondary,
}));

export const Intro = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr) auto',
  alignItems: 'center',
  '& > button': { gridColumn: 2, gridRow: '1 / 3' },
  [theme.breakpoints.down('sm')]: {
    '& > button': { gridRow: 1 },
    '& > div:last-child': { gridColumn: '1 / -1' },
  },
}));

export const Sample = styled('div')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  background: theme.maker.surface.inset,
  borderRadius: theme.maker.corner.controlLg,
  padding: '24px 28px',
  gap: 24,
  overflowWrap: 'anywhere',
  '& > span': {
    fontSize: 52,
    lineHeight: 1.2,
    letterSpacing: '-0.04em',
    paddingRight: 24,
    borderRight: `1px solid ${theme.maker.border.default}`,
  },
  '& strong': { display: 'block', fontSize: 22, fontWeight: 700, marginBottom: 6, lineHeight: 1.3 },
  [theme.breakpoints.down('sm')]: {
    padding: 16,
    '& > span': { display: 'none' },
    '& strong': { fontSize: 19 },
  },
}));

export const Files = styled(Stack)(({ theme }) => ({
  gap: 0,
  '& > div': {
    borderTop: `1px solid ${theme.maker.border.default}`,
    paddingBlock: 10,
    '& > div:first-child': { flex: '1 1 112px' },
  },
  '& > div:last-child': { paddingBottom: 0 },
}));
