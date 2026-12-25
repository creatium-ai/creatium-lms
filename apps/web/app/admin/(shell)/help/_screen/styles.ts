'use client';

import { styled } from '@mui/material/styles';
import { Card } from '../../../_ui/parts';
import { rowCard } from '../../../_ui/settings-styles';

export const Panel = styled(Card)(({ theme }) => ({
  display: 'grid',
  gap: 20,
  padding: 30,
  [theme.breakpoints.down('sm')]: { padding: 20 },
}));

export const Form = styled('form')({
  position: 'relative',
  display: 'grid',
  gap: 20,
  minWidth: 0,
  // Always in the page, so a problem is read out, and out of the way until there is one.
  '& > [role="alert"]:empty': { position: 'absolute' },
});

/** Who gets the reply on the left, the button on the right. One under the other on a phone. */
export const Foot = styled('div')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 16,
  minWidth: 0,
  paddingTop: 20,
  borderTop: `1px solid ${theme.maker.border.default}`,
  [theme.breakpoints.down('sm')]: { display: 'grid', gap: 12, paddingTop: 16 },
}));

export const Reply = styled('p')(({ theme }) => ({
  ...theme.typography.body,
  minWidth: 0,
  margin: 0,
  color: theme.maker.text.secondary,
  overflowWrap: 'anywhere',
  '& strong': { fontWeight: 600, color: theme.maker.scale.teal['700'] },
}));

/** The address and the button that copies it, or one above the other on a phone. */
export const Address = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr) auto',
  gap: 12,
  alignItems: 'end',
  [theme.breakpoints.down('sm')]: { gridTemplateColumns: 'minmax(0, 1fr)' },
}));

export const Outcome = styled('div')({
  display: 'flex',
  alignItems: 'center',
  gap: 20,
  minWidth: 0,
});

export const Mark = styled('span')(({ theme }) => ({
  display: 'grid',
  flex: 'none',
  placeItems: 'center',
  width: 48,
  height: 48,
  borderRadius: '50%',
  background: theme.maker.scale.teal['700'],
  color: theme.maker.text.onAction,
  '&[data-tone="warning"]': {
    background: theme.maker.scale.gold['100'],
    color: theme.maker.scale.teal['700'],
  },
}));

export const OutcomeTitle = styled('h1')(({ theme }) => ({
  ...theme.typography.h2,
  margin: 0,
  color: theme.maker.scale.teal['700'],
  outline: 'none',
}));

export const Section = styled('section')({ display: 'grid', gap: 12, minWidth: 0 });

export const SectionTitle = styled('h2')(({ theme }) => ({
  ...theme.typography.sectionHeader,
  margin: 0,
  color: theme.maker.scale.teal['700'],
}));

export const Requests = styled(Card)<{ component: 'ul' }>(({ theme }) => ({
  margin: 0,
  listStyle: 'none',
  ...rowCard(theme),
}));

export const Request = styled('li')({
  display: 'flex',
  alignItems: 'center',
  gap: 16,
  minHeight: 56,
  padding: '10px var(--row-side)',
});

/** The subject and its day: on one line, or one under the other on a phone. */
export const RequestWords = styled('span')(({ theme }) => ({
  display: 'flex',
  flex: '1 1 0',
  alignItems: 'baseline',
  justifyContent: 'space-between',
  gap: '2px 16px',
  minWidth: 0,
  [theme.breakpoints.down('sm')]: { display: 'grid', justifyContent: 'start' },
}));

export const Subject = styled('span')(({ theme }) => ({
  ...theme.typography.label,
  minWidth: 0,
  color: theme.maker.scale.teal['700'],
  overflowWrap: 'anywhere',
}));

export const When = styled('span')(({ theme }) => ({
  ...theme.typography.bodySm,
  flex: 'none',
  color: theme.maker.text.secondary,
}));
