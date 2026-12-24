'use client';

import { styled } from '@mui/material/styles';
import { WIDE } from '../../_shared/provider-styles';

export { Actions, Form, ProviderCards, Row, Said, Stack } from '../../_shared/provider-styles';

/** A provider's mark and its name: on one line, or the mark above on a small tile. */
export const Named = styled('span')(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  gap: theme.maker.space.xs,
  [WIDE]: { flexDirection: 'row', alignItems: 'center', gap: theme.maker.space.sm },
}));

export const SavedKey = styled('div')(({ theme }) => ({
  ...theme.typography.bodySm,
  display: 'grid',
  flex: '1 1 240px',
  minWidth: 0,
  overflowWrap: 'anywhere',
  '& > span': { color: theme.maker.text.secondary },
}));
