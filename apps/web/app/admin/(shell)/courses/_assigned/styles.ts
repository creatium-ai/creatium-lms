'use client';

import { styled } from '@mui/material/styles';
import { CardTitle, PanelCard } from '../_course/panel-styles';

export const Stack = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr)',
  gap: theme.maker.space.lg,
  minWidth: 0,
  overflowWrap: 'anywhere',
  '& [role="radio"]': {
    '@media (pointer: coarse)': { minHeight: 44, alignItems: 'center' },
  },
}));

/** One card, the same as the one of the course's details beside it. */
export const Section = PanelCard;

export const Head = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'flex-start',
  justifyContent: 'space-between',
  gap: theme.maker.space.sm,
  marginBottom: 14,
}));

export const Title = styled(CardTitle)({ marginBottom: 6 });

/** What came of a change. An empty message takes no room. */
export const Messages = styled('div')(({ theme }) => ({
  '& > :not(:empty)': { marginBottom: theme.maker.space.md },
}));

export const Frame = styled('div')(({ theme }) => ({
  minWidth: 0,
  paddingTop: 10,
  borderTop: `1px solid ${theme.maker.border.default}`,
}));

/** The groups and teams. It takes focus when the row that had it goes, so it has no outline. */
export const List = styled('div')(({ theme }) => ({
  display: 'grid',
  justifyItems: 'start',
  gap: theme.maker.space.md,
  minWidth: 0,
  overflowWrap: 'anywhere',
  '& > ul': { width: '100%' },
  '& > ul b': { fontSize: 16, lineHeight: 1.3 },
  '& > ul small': { fontSize: 14 },
  '& > :not(ul)': { marginBlock: theme.maker.space.xs },
  '&:focus': { outline: 'none' },
}));

export const Text = styled('p')(({ theme }) => ({
  ...theme.typography.bodySm,
  margin: 0,
  color: theme.maker.text.secondary,
}));

/** Belongs to the field above it. */
export const DueNote = styled(Text)(({ theme }) => ({ marginTop: theme.maker.space.sm }));

export const DueRefused = styled('div')(({ theme }) => ({ marginTop: theme.maker.space.md }));

export const Count = styled('p')(({ theme }) => ({
  ...theme.typography.label,
  margin: 0,
  color: theme.maker.text.primary,
}));
