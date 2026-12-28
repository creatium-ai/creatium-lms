'use client';

import { styled } from '@mui/material/styles';

export const Email = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.lg,
  color: theme.maker.text.primary,
  gridTemplateColumns: 'minmax(0, 1fr)',
}));

export const Sender = styled('div')(({ theme }) => ({
  ...theme.typography.label,
  display: 'flex',
  alignItems: 'center',
  gap: theme.maker.space.sm,
  color: theme.maker.surface.action,
}));

export const Heading = styled('h3')(({ theme }) => ({
  ...theme.typography.sectionTitle,
  margin: 0,
  color: theme.maker.surface.action,
}));

export const Note = styled('p')(({ theme }) => ({
  ...theme.typography.bodySm,
  margin: 0,
  marginTop: theme.maker.space.xxs,
  color: theme.maker.text.secondary,
  '&[data-late]': { color: theme.maker.scale.error['700'] },
}));

export const Courses = styled('ul')(({ theme }) => ({
  listStyle: 'none',
  margin: 0,
  padding: 0,
  background: theme.maker.surface.actionSecondary,
  border: '1px solid ' + theme.maker.border.default,
  borderRadius: theme.maker.corner.container,
}));

export const Course = styled('li')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: theme.maker.space.sm,
  padding: theme.maker.space.md,
  '& + li': { borderTop: '1px solid ' + theme.maker.border.default },
  [theme.breakpoints.down('sm')]: { padding: theme.maker.space.sm },
}));

export const Name = styled('b')(({ theme }) => ({
  ...theme.typography.fieldValue,
}));

export const Action = styled('span')(({ theme }) => ({
  ...theme.typography.label,
  display: 'inline-flex',
  alignItems: 'center',
  borderRadius: theme.maker.corner.controlMd,
  border: '1px solid ' + theme.maker.border.default,
  minHeight: theme.maker.controlHeight.md,
  paddingInline: theme.maker.controlPaddingX.md,
  color: theme.maker.surface.action,
  '&[data-main]': {
    borderColor: theme.maker.surface.action,
    background: theme.maker.surface.action,
    color: theme.maker.text.onAction,
  },
}));

export const Disclaimer = styled(Note)(({ theme }) => ({
  ...theme.typography.caption,
  borderTop: '1px solid ' + theme.maker.border.default,
  paddingTop: theme.maker.space.md,
}));
