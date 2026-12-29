'use client';

import { styled } from '@mui/material/styles';
import { SHORT_SCREEN } from '@open-lms/maker-ui';
import { Lead, Title } from './new-styles';

export const Head = styled('div')(({ theme }) => ({
  margin: '14px 0 -7px',
  textAlign: 'center',
  [theme.breakpoints.down('sm')]: { margin: '-3px 0 -17px', textAlign: 'left' },
  [SHORT_SCREEN]: { marginTop: 0 },
}));

export const Question = styled(Title)(({ theme }) => ({
  fontSize: 36,
  letterSpacing: '-0.03em',
  [theme.breakpoints.down('sm')]: { fontSize: 26, letterSpacing: '-0.03em' },
}));

/** A phone asks with the title alone. */
export const Line = styled(Lead)(({ theme }) => ({
  marginTop: 13,
  fontWeight: 450,
  [theme.breakpoints.down('sm')]: { display: 'none' },
  [SHORT_SCREEN]: { display: 'none' },
}));

export const First = styled('div')(({ theme }) => ({
  display: 'grid',
  justifyItems: 'center',
  gap: 28,
  width: '100%',
  maxWidth: 790,
  marginInline: 'auto',
  [theme.breakpoints.down('sm')]: {
    gap: 16,
  },
  [SHORT_SCREEN]: { gap: 16 },
}));

/** The ways to start that need no link. Side by side, on a phone too. */
export const Others = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  justifyContent: 'center',
  gap: 12,
  [theme.breakpoints.down('sm')]: {
    width: '100%',
    '& > button': { flex: '1 1 auto', height: 44 },
  },
  [SHORT_SCREEN]: { '& > button': { height: 44 } },
}));

export const Choices = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
  gap: 16,
  width: '100%',
  [theme.breakpoints.down('sm')]: { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 14 },
  [SHORT_SCREEN]: { gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' },
}));

/** The picture and the name say it on a phone. */
const SMALL = { '& > span': { display: 'none' } } as const;

/** Clear white glass: a line around it, and a bright edge inside that line. */
export const Choice = styled('button')(({ theme: { maker, typography, breakpoints } }) => ({
  display: 'flex',
  flexDirection: 'column',
  minWidth: 0,
  padding: '10px 10px 17px',
  border: `1px solid ${maker.border.default}`,
  borderRadius: 22,
  background: `color-mix(in srgb, ${maker.scale.paper.white} 55%, transparent)`,
  boxShadow: `inset 0 0 0 1px ${maker.scale.paper.white}`,
  color: maker.text.secondary,
  textAlign: 'left',
  cursor: 'pointer',
  '&:hover:not(:disabled)': { background: maker.scale.paper.white },
  '&:focus-visible': { outline: `3px solid ${maker.border.focused}`, outlineOffset: 2 },
  '&:disabled': { cursor: 'default', opacity: 0.7 },
  '& > img': {
    display: 'block',
    width: '100%',
    aspectRatio: '1 / 1',
    objectFit: 'cover',
    borderRadius: 14,
  },
  '& > b': {
    ...typography.sectionHeader,
    margin: '14px 9px 0',
    fontSize: 17,
    fontWeight: 500,
    color: maker.scale.teal['700'],
  },
  '& > span': { ...typography.body2, margin: '5px 9px 0', fontSize: 14, fontWeight: 450 },
  [breakpoints.down('sm')]: {
    ...SMALL,
    padding: '8px 8px 13px',
    '& > img': { aspectRatio: '149 / 129' },
    '& > b': { margin: '11px 6px 0', fontSize: 15 },
  },
  [SHORT_SCREEN]: { ...SMALL, '& > img': { aspectRatio: '16 / 9' } },
}));
