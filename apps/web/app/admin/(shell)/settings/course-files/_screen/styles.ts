'use client';

import { styled } from '@mui/material/styles';

export { Soft } from '../../people-fields/_screen/styles';
export {
  About,
  Changes,
  DeleteNow,
  Fact,
  Facts,
  Message,
  Name,
  Row,
  Rows,
  Search,
} from '../../../courses/_deleted/styles';
export { Reasons } from '../../../courses/_package/styles';

/** What can be chosen, one under the other. */
export const Form = styled('div')(({ theme }) => ({
  display: 'grid',
  justifyItems: 'start',
  gap: theme.maker.space.md,
  minWidth: 0,
  '& > [role="status"], & > [role="alert"]': { justifySelf: 'stretch' },
}));

/** What is said, one under the other. */
export const Said = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.sm,
  '&:focus': { outline: 'none' },
}));

/** As wide as what it holds needs, and no wider than a phone. */
export const Keep = styled('div')({ width: '100%', maxWidth: 260 });
