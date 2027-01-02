'use client';

import { styled } from '@mui/material/styles';
import { Status } from '../_list/styles';

/** The library type filter occupies its own full row on a phone, like Show and Search. */
export const TypeField = styled(Status)({
  '@media (max-width: 759.95px)': { '&&': { flexBasis: '100%', order: 0 } },
});

export const ShowAll = styled('div')({ display: 'grid', justifyItems: 'center' });

/** A card and its menu beside it. On a phone the card is a row, which leaves room at its end. */
export const Cell = styled('li')(({ theme }) => ({
  position: 'relative',
  [theme.breakpoints.down('sm')]: { '&[data-menu] > :first-child': { paddingInlineEnd: 48 } },
}));

export const WithIcon = styled('span')({
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  '& > svg': { flex: 'none' },
});

/** On the corner of the picture, or at the end of the row on a phone. */
export const CardMenu = styled('div')(({ theme }) => ({
  position: 'absolute',
  top: 18,
  insetInlineEnd: 18,
  display: 'grid',
  borderRadius: theme.maker.corner.pill,
  background: theme.maker.surface.card,
  [theme.breakpoints.down('sm')]: {
    top: '50%',
    insetInlineEnd: 0,
    transform: 'translateY(-50%)',
    background: 'none',
  },
}));

/** Below the bar at the top of a phone when it is scrolled to. */
export const Said = styled('div')({ scrollMarginTop: 96 });
