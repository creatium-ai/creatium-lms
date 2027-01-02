'use client';

import { styled } from '@mui/material/styles';

export { Group, GroupName, ListCard, Soft } from '../../people-fields/_screen/styles';

/** The whole address, as it was given. */
export const Address = styled('h2')(({ theme }) => ({
  ...theme.typography.label,
  minWidth: 0,
  margin: 0,
  color: theme.maker.text.primary,
  overflowWrap: 'anywhere',
}));
