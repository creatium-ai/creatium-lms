'use client';

import { styled } from '@mui/material/styles';
import { Card } from '../../../_ui/parts';
import { SIDE, Title as OutlineTitle } from './outline-styles';

/** A card beside the curriculum; on a phone the list sits on the page itself. */
export const Learned = styled(Card)(({ theme }) => ({
  gridArea: 'learned',
  alignSelf: 'start',
  display: 'grid',
  gap: 14,
  minWidth: 0,
  padding: SIDE,
  borderRadius: 20,
  [theme.breakpoints.down('sm')]: {
    padding: 0,
    background: 'none',
    border: 0,
    borderRadius: 0,
    boxShadow: 'none',
  },
}));

export const Title = OutlineTitle;

/** Closer together, so the facts under it stay near. */
export const Quiet = styled('div')({
  display: 'grid',
  gap: 8,
  minWidth: 0,
  '& > ul': { gap: 6 },
});

export const QuietTitle = styled('h3')(({ theme }) => ({
  ...theme.typography.label,
  margin: 0,
  color: theme.maker.text.secondary,
}));

export const List = styled('ul')(({ theme }) => ({
  ...theme.typography.bodySm,
  display: 'grid',
  gap: 12,
  margin: 0,
  padding: 0,
  listStyle: 'none',
  color: theme.maker.text.primary,
  fontSize: 14.5,
  lineHeight: 1.45,
  '& > li': {
    display: 'grid',
    gridTemplateColumns: 'auto minmax(0, 1fr)',
    gap: 12,
    overflowWrap: 'anywhere',
  },
  // In the middle of the first line.
  '& svg': { marginTop: 3, color: theme.maker.scale.gold['600'] },
}));
