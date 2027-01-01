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
