'use client';

import { styled } from '@mui/material/styles';

export const Stack = styled('div')(({ theme }) => ({
  ...theme.typography.body,
  color: theme.maker.text.primary,
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr)',
  gap: theme.maker.space.md,
}));

export const Row = styled('div')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  flexWrap: 'wrap',
  gap: theme.maker.space.xs,
  overflowWrap: 'anywhere',
  '& > div': { minWidth: 0 },
}));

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
  background: theme.maker.scale.teal['50'],
  fontFamily: 'inherit',
  borderRadius: theme.maker.corner.controlLg,
  padding: theme.maker.space.lg,
  gap: theme.maker.space.lg,
  overflowWrap: 'anywhere',
  '& > span': {
    ...theme.typography.display,
    fontFamily: 'inherit',
    flex: 'none',
    whiteSpace: 'nowrap',
    paddingRight: theme.maker.space.lg,
    borderRight: `${theme.maker.borderWidth.default}px solid ${theme.maker.border.default}`,
  },
  '& strong': {
    ...theme.typography.sectionTitle,
    fontFamily: 'inherit',
    fontWeight: theme.typography.fontWeightBold,
    display: 'block',
    marginBottom: theme.maker.space.xxs,
  },
  [theme.breakpoints.down('sm')]: {
    padding: theme.maker.space.md,
    '& > span': { display: 'none' },
    '& strong': {
      ...theme.typography.sectionHeader,
      fontFamily: 'inherit',
      fontWeight: theme.typography.fontWeightBold,
    },
  },
}));

const truncate = {
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
} as const;

export const FileName = styled(Help)(truncate);

export const Files = styled(Stack)(({ theme }) => ({
  gap: 0,
  '& > div': {
    borderTop: `${theme.maker.borderWidth.default}px solid ${theme.maker.border.default}`,
    paddingBlock: theme.maker.space.sm,
    '& > div:first-child': { flex: '1 1 0', minWidth: 80 },
  },
  '& > div:last-child': { paddingBottom: 0 },
}));

export const Family = styled('span')(({ theme }) => ({
  ...theme.typography.sectionHeader,
  ...truncate,
  display: 'block',
  maxWidth: '100%',
  fontSize: theme.maker.space.md + theme.maker.space.xxs,
  fontWeight: theme.typography.fontWeightRegular,
}));
