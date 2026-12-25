'use client';

import { styled } from '@mui/material/styles';
import { SHORT_SCREEN } from '@open-lms/maker-ui';
import { Lead } from './new-styles';

export const Head = styled('div')(({ theme }) => ({
  textAlign: 'center',
  [theme.breakpoints.down('sm')]: { textAlign: 'left' },
}));

/** A phone asks with the title alone. */
export const Line = styled(Lead)(({ theme }) => ({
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
    '& > button': { width: '100%', height: 44 },
  },
}));

export const Choices = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
  gap: 16,
  width: '100%',
  [theme.breakpoints.down('sm')]: { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 14 },
  [SHORT_SCREEN]: { gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' },
}));

/** Clear white glass: a line around it, and a bright edge inside that line. */
export const Choice = styled('button')(({ theme: { maker, typography, breakpoints } }) => ({
  display: 'flex',
  flexDirection: 'column',
  minWidth: 0,
  padding: '10px 10px 18px',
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
    fontWeight: 500,
    color: maker.scale.teal['700'],
  },
  '& > span': { ...typography.body2, margin: '3px 9px 0' },
  // The picture and the name say it on a phone.
  [breakpoints.down('sm')]: {
    padding: '8px 8px 16px',
    '& > img': { aspectRatio: '149 / 129' },
    '& > b': { margin: '12px 6px 0', fontSize: 14 },
    '& > span': { display: 'none' },
  },
  [SHORT_SCREEN]: {
    padding: '8px 8px 12px',
    '& > img': { aspectRatio: '16 / 9' },
    '& > span': { display: 'none' },
  },
}));
