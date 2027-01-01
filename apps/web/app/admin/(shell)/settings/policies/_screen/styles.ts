'use client';

import { styled } from '@mui/material/styles';
import { ShellLink } from '../../../../_ui/parts';

export { Group, GroupName, ListCard, Soft } from '../../people-fields/_screen/styles';

export const PolicyLink = styled(ShellLink)(({ theme }) => ({
  ...theme.typography.label,
  justifySelf: 'start',
  paddingBlock: theme.maker.space.xs,
  color: theme.maker.text.primary,
  textDecoration: 'none',
  overflowWrap: 'anywhere',
  '&:hover': { textDecoration: 'underline', textUnderlineOffset: 3 },
  '&:focus-visible': { outline: `2px solid ${theme.maker.border.focused}`, outlineOffset: 2 },
}));

export const Buttons = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  gap: theme.maker.space.sm,
}));

/** As high as the editor that comes here, so nothing under it moves. */
export const Waiting = styled('div')({
  display: 'grid',
  placeItems: 'center',
  minHeight: 380,
});

/** When it was accepted, or that it was not: under the name on a phone. */
export const When = styled('span')(({ theme }) => ({
  ...theme.typography.bodySm,
  color: theme.maker.text.secondary,
}));
