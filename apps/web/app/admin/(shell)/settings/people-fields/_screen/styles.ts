'use client';

import { styled } from '@mui/material/styles';
import { Card } from '../../../../_ui/parts';

export const ListCard = styled(Card)(({ theme }) => ({
  minWidth: 0,
  padding: `${theme.maker.space.md}px 26px`,
  [theme.breakpoints.down('sm')]: { padding: theme.maker.space.md },
}));

export const Soft = styled('p')(({ theme }) => ({
  ...theme.typography.bodySm,
  margin: 0,
  color: theme.maker.text.secondary,
}));

/** Some inputs under one name. */
export const Group = styled('div')(({ theme }) => ({
  display: 'grid',
  justifyItems: 'start',
  gap: theme.maker.space.xs,
  minWidth: 0,
  '& > ul, & > div': { justifySelf: 'stretch' },
}));

export const GroupName = styled('span')(({ theme }) => ({
  ...theme.typography.fieldLabel,
  color: theme.maker.text.primary,
}));

export const ChoiceRows = styled('ul')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.xs,
  minWidth: 0,
  margin: 0,
  padding: 0,
  listStyle: 'none',
}));

/** A choice with its menu, which stays beside the input when an error is under it. */
export const ChoiceRow = styled('li')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr) auto',
  alignItems: 'start',
  gap: theme.maker.space.xxs,
  minWidth: 0,
}));

/** As tall as the input beside it, so the menu is level with what is typed. */
export const Beside = styled('span')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  height: theme.maker.controlHeight.input,
}));

export const Buttons = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  gap: theme.maker.space.xs,
}));

/** Short sentences one under the other. A long list scrolls by itself. */
export const Lines = styled('ul')(({ theme }) => ({
  ...theme.typography.body,
  display: 'grid',
  gap: theme.maker.space.xxs,
  maxHeight: 200,
  overflowY: 'auto',
  margin: 0,
  padding: 0,
  listStyle: 'none',
  overflowWrap: 'anywhere',
}));
