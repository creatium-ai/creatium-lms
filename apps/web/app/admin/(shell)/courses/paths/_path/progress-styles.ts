'use client';

import { styled } from '@mui/material/styles';
import { Card } from '../../../../_ui/parts';

/** The courses, and beside them how the path is going when somebody has it. */
export const Below = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr)',
  gridTemplateAreas: '"title" "modules" "details"',
  gap: 18,
  minWidth: 0,
  [theme.breakpoints.up('md')]: {
    columnGap: 44,
    '&[data-progress="true"]': {
      gridTemplateColumns: 'minmax(0, 1fr) 284px',
      gridTemplateRows: 'auto 1fr',
      gridTemplateAreas: '"title details" "modules details"',
    },
  },
}));

export const Progress = styled(Card)(({ theme }) => ({
  gridArea: 'details',
  alignSelf: 'start',
  display: 'grid',
  gap: 24,
  padding: '32px 26px 26px',
  borderRadius: 28,
  textAlign: 'center',
  '& > a': { justifySelf: 'center' },
  [theme.breakpoints.down('md')]: {
    '& > a': { justifySelf: 'start' },
    gridTemplateColumns: '88px minmax(0, 1fr)',
    alignItems: 'center',
    gap: '8px 18px',
    padding: 18,
    borderRadius: 22,
    textAlign: 'start',
    '& > :first-of-type': { gridRow: '1 / span 2' },
  },
}));

export const Share = styled('div')(({ theme }) => ({
  position: 'relative',
  display: 'grid',
  placeItems: 'center',
  '& > *': { gridArea: '1 / 1' },
  '& > svg': { width: 144, maxWidth: '100%', transform: 'rotate(-90deg)' },
  '& circle': { fill: 'none', stroke: theme.maker.scale.gold['100'] },
  '& [data-done]': { stroke: theme.maker.scale.gold['500'], strokeLinecap: 'round' },
  '& > p': { ...theme.typography.bodySm, margin: 0, color: theme.maker.text.secondary },
  '& b': {
    ...theme.typography.pageTitle,
    display: 'block',
    color: theme.maker.scale.teal['700'],
    fontSize: 34,
    lineHeight: 1.15,
  },
  [theme.breakpoints.down('md')]: {
    '& > p': { fontSize: 11, textAlign: 'center' },
    '& b': { fontSize: 20 },
  },
}));

export const People = styled('p')(({ theme }) => ({
  ...theme.typography.body,
  margin: 0,
  color: theme.maker.text.secondary,
}));
