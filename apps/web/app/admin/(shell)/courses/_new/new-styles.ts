'use client';

import { styled } from '@mui/material/styles';
import { SHORT_SCREEN } from '@open-lms/maker-ui';
import { Card } from '../../../_ui/parts';

/** On a phone the fields sit on the page itself: a card would only take their width. */
export const FormCard = styled(Card)(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.lg,
  padding: theme.maker.space.xl,
  [theme.breakpoints.down('sm')]: {
    padding: 0,
    background: 'none',
    border: 0,
    borderRadius: 0,
    boxShadow: 'none',
  },
  [SHORT_SCREEN]: { gap: theme.maker.space.md, padding: theme.maker.space.lg },
}));

/** The form, and the picture of the course beside it where there is room for both. */
export const Details = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr) 320px',
  gap: theme.maker.space.lg,
  alignItems: 'start',
  minWidth: 0,
  [theme.breakpoints.down('md')]: { gridTemplateColumns: 'minmax(0, 1fr)' },
  [SHORT_SCREEN]: { gridTemplateColumns: 'minmax(0, 1fr)' },
}));

export const Cover = styled(Card)(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.md,
  padding: 12,
  '& > img': {
    display: 'block',
    width: '100%',
    aspectRatio: '1 / 1',
    objectFit: 'cover',
    objectPosition: '60% 50%',
    borderRadius: 16,
  },
  '& > div': { padding: '0 8px 10px' },
  [theme.breakpoints.down('md')]: { display: 'none' },
  [SHORT_SCREEN]: { display: 'none' },
}));

export const CoverTitle = styled('p')(({ theme }) => ({
  ...theme.typography.subtitle1,
  margin: 0,
  color: theme.maker.scale.teal['700'],
}));

export const Title = styled('h1')(({ theme }) => ({
  ...theme.typography.pageTitle,
  margin: 0,
  color: theme.maker.scale.teal['700'],
  overflowWrap: 'anywhere',
  '&:focus': { outline: 'none' },
}));

export const Lead = styled('p')(({ theme }) => ({
  ...theme.typography.body1,
  margin: 0,
  marginTop: theme.maker.space.xs,
  color: theme.maker.text.secondary,
}));

/** The name of the course, which can be one long word. */
export const Head = styled('div')({ minWidth: 0 });

/** Dragging is for a wide page. */
export const DragLead = styled(Lead)(({ theme }) => ({
  [theme.breakpoints.down('md')]: { display: 'none' },
  [SHORT_SCREEN]: { display: 'none' },
}));

/** The name and the description side by side where the screen is wide but short. */
export const Fields = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.lg,
  minWidth: 0,
  [SHORT_SCREEN]: { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', alignItems: 'start' },
}));
