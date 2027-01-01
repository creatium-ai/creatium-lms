'use client';

import { styled } from '@mui/material/styles';
import { ShellLink } from '../../../../_ui/parts';

export { Buttons, Group, GroupName, ListCard, Soft } from '../../people-fields/_screen/styles';

export const BadgeLink = styled(ShellLink)(({ theme }) => ({
  ...theme.typography.label,
  justifySelf: 'start',
  paddingBlock: theme.maker.space.xs,
  color: theme.maker.text.primary,
  textDecoration: 'none',
  overflowWrap: 'anywhere',
  '&:hover': { textDecoration: 'underline', textUnderlineOffset: 3 },
  '&:focus-visible': { outline: `2px solid ${theme.maker.border.focused}`, outlineOffset: 2 },
}));

/** The picture of a badge with its words beside it. */
export const Beside = styled('div')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: theme.maker.space.md,
  minWidth: 0,
}));

/** The picture of a shape with its name, in a choice. */
export const Shape = styled('span')(({ theme }) => ({
  display: 'inline-flex',
  alignItems: 'center',
  gap: theme.maker.space.xs,
}));

/** Takes a file that is dropped on it. */
export const Picture = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.sm,
  justifyItems: 'start',
  '&[data-over="true"]': { outline: `2px solid ${theme.maker.border.focused}`, outlineOffset: 4 },
}));

export const PictureName = styled('span')(({ theme }) => ({
  ...theme.typography.label,
  color: theme.maker.text.primary,
}));

export const Problem = styled('p')(({ theme }) => ({
  ...theme.typography.bodySm,
  margin: 0,
  color: theme.maker.status.error.fg,
}));
