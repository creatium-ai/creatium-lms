'use client';

import { styled } from '@mui/material/styles';

/** One small menu ends each row. */
export { ShortRows as ToolRows } from '../../sign-in/_screen/styles';

const fieldset = { display: 'grid', minWidth: 0, margin: 0, padding: 0, border: 0 };

export const Controls = styled('fieldset')(({ theme }) => ({
  ...fieldset,
  gap: theme.maker.space.md,
}));

export const Privacy = styled('fieldset')(({ theme }) => ({
  ...fieldset,
  gap: theme.maker.space.sm,
}));

export const Legend = styled('legend')(({ theme }) => ({
  ...theme.typography.label,
  padding: 0,
  marginBottom: theme.maker.space.xs,
  color: theme.maker.text.primary,
}));

export const Soft = styled('p')(({ theme }) => ({
  ...theme.typography.bodySm,
  margin: 0,
  color: theme.maker.text.secondary,
}));

/** One line, closed until somebody wants to know more. */
export const Closed = styled('details')(({ theme }) => ({
  ...theme.typography.bodySm,
  color: theme.maker.text.secondary,
  overflowWrap: 'anywhere',
  '& > summary': { paddingBlock: theme.maker.space.sm, cursor: 'pointer' },
  '& dl': { display: 'grid', gap: theme.maker.space.xs, margin: 0 },
  '& dt': { color: theme.maker.text.primary },
  '& dd': { margin: 0, whiteSpace: 'pre-line' },
}));

/** What a new file changes, one on each line. */
export const Lines = styled('ul')(({ theme }) => ({
  ...theme.typography.bodySm,
  color: theme.maker.text.secondary,
  display: 'grid',
  gap: theme.maker.space.xs,
  margin: 0,
  paddingInlineStart: theme.maker.space.lg,
}));

/** What is said below a field. It takes no room while there is nothing to say. */
export const Below = styled('div')(({ theme }) => ({
  '&:not(:empty)': { marginTop: theme.maker.space.sm },
}));

/** What a test found: how it went, then what that means. */
export const Findings = styled('ul')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.md,
  margin: 0,
  padding: 0,
  listStyle: 'none',
}));

export const Finding = styled('li')(({ theme }) => ({
  ...theme.typography.body,
  display: 'grid',
  justifyItems: 'start',
  gap: theme.maker.space.xxs,
  color: theme.maker.text.primary,
}));
