'use client';

import { styled } from '@mui/material/styles';
import { SHORT_SCREEN } from '@open-lms/maker-ui';
import { Card } from '../../../_ui/parts';

/** On a phone the fields sit on the page itself: a card would only take their width. */
export const FormCard = styled(Card)(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.lg,
  // So that the first step of a new course fits a window of 900px, without scrolling.
  padding: `${theme.maker.space.md}px ${theme.maker.space.xl}px`,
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
  gridTemplateColumns: 'minmax(0, 1fr) 340px',
  gap: theme.maker.space.lg,
  alignItems: 'start',
  minWidth: 0,
  [theme.breakpoints.down('md')]: { gridTemplateColumns: 'minmax(0, 1fr)' },
  [SHORT_SCREEN]: { gridTemplateColumns: 'minmax(0, 1fr)' },
}));

/** On a phone the picture stands on the page itself, as the form does. */
export const Cover = styled(Card)(({ theme }) => ({
  padding: 12,
  borderRadius: 24,
  // The pictures to choose from hang out of it.
  overflow: 'visible',
  [theme.breakpoints.down('sm')]: {
    padding: 0,
    background: 'none',
    border: 0,
    boxShadow: 'none',
  },
}));

export const Title = styled('h1')(({ theme }) => ({
  ...theme.typography.pageTitle,
  margin: 0,
  color: theme.maker.scale.teal['700'],
  overflowWrap: 'anywhere',
  '&:focus': { outline: 'none' },
  [theme.breakpoints.down('sm')]: { fontSize: 28, lineHeight: 1.2 },
}));

export const Lead = styled('p')(({ theme }) => ({
  ...theme.typography.body1,
  margin: 0,
  marginTop: theme.maker.space.xs,
  color: theme.maker.text.secondary,
}));

/** The first question, and at its end the other way to make courses. */
export const DetailsHead = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'baseline',
  justifyContent: 'space-between',
  columnGap: theme.maker.space.lg,
  minWidth: 0,
}));

/** Ways to start that need nothing typed. */
export const OtherWays = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  columnGap: theme.maker.space.lg,
  // A link is taller than its words, so the space under them is there already. Without this the
  // first step is too high for a window of 900px on a touch screen.
  marginBottom: -theme.maker.space.sm,
}));

/** The name of the course, which can be one long word. */
export const Head = styled('div')({ minWidth: 0 });

/** Dragging is for a wide page. */
export const DragLead = styled(Lead)(({ theme }) => ({
  [theme.breakpoints.down('md')]: { display: 'none' },
  [SHORT_SCREEN]: { display: 'none' },
}));

/** The name and the description side by side where the screen is wide but short. */
export const Fields = styled('div')({
  display: 'grid',
  gap: 16,
  minWidth: 0,
  [SHORT_SCREEN]: { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', alignItems: 'start' },
});
