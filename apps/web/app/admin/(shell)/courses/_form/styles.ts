'use client';

import { styled } from '@mui/material/styles';
import { TextArea } from '@open-lms/maker-ui';
import { Card, PageStack } from '../../../_ui/parts';

/** A form is easier to read narrow, so it sits in the middle of a wide page. */
export const Page = styled(PageStack)({ width: '100%', maxWidth: 820, marginInline: 'auto' });

/** On a phone the fields sit on the page itself: a card would only take their width. */
export const FormCard = styled(Card)(({ theme }) => ({
  // With no card there is no edge to cut at, and the focus ring of a field reaches past the form.
  [theme.breakpoints.down('sm')]: {
    background: 'none',
    border: 0,
    borderRadius: 0,
    overflow: 'visible',
  },
}));

export const Form = styled('form')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.md,
  minWidth: 0,
  padding: theme.maker.space.lg,
  [theme.breakpoints.down('sm')]: { padding: 0 },
  // A dialog has room around its body already.
  '&[data-in-dialog]': { padding: 0 },
}));

/** As tall as its rows, so the whole form fits a laptop's screen. It can be dragged taller. */
export const Lines = styled(TextArea)({ '& textarea': { minHeight: 0 } });

/** More room under the switch: what follows it can be a picture, whose edge looks closer. */
export const Order = styled('div')(({ theme }) => ({ marginBottom: theme.maker.space.xs }));

export const Length = styled('fieldset')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.xs,
  margin: 0,
  padding: 0,
  border: 0,
  minWidth: 0,
}));

export const Legend = styled('legend')(({ theme }) => ({
  ...theme.typography.label,
  padding: 0,
  marginBottom: theme.maker.space.xs,
}));

export const Pair = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'repeat(2, minmax(0, 140px))',
  gap: theme.maker.space.sm,
}));

export const Hint = styled('p')(({ theme }) => ({
  ...theme.typography.caption,
  margin: 0,
  color: theme.maker.text.secondary,
}));

export const Buttons = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: theme.maker.space.sm,
  paddingTop: theme.maker.space.md,
  borderTop: `1px solid ${theme.maker.border.default}`,
  [theme.breakpoints.down('sm')]: { '& > button': { flexGrow: 1 } },
}));

/** A line of its own in a message. A long name or address breaks where it must. */
export const Theirs = styled('span')(({ theme }) => ({
  display: 'block',
  marginTop: theme.maker.space.xs,
  overflowWrap: 'anywhere',
}));
