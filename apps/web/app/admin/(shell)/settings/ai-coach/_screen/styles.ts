'use client';

import { styled } from '@mui/material/styles';
import { Card } from '../../../../_ui/parts';

/** One track that takes all the room there is, and no more. */
const WHOLE = 'minmax(0, 1fr)';

/** What came of saving takes no room until there is something to say. */
export const Below = styled('div')({
  minWidth: 0,
  '& > :first-child:has(> [role] > *)': { marginBottom: 20 },
});

/** The portrait's card beside the fields, or above them where there is no room. */
export const Columns = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 288px) minmax(0, 1fr)',
  gap: 20,
  alignItems: 'start',
  [theme.breakpoints.down('md')]: { gridTemplateColumns: WHOLE, gap: 14 },
}));

export const Fields = styled('div')({ display: 'grid', gap: 24, minWidth: 0 });

/** The picture and what can be done with it. A file can be dropped anywhere on it. */
export const PictureCard = styled(Card)({ display: 'grid', gap: 12, padding: 12 });

export const PictureButtons = styled('div')({
  display: 'flex',
  flexWrap: 'wrap',
  gap: 8,
  '& > button': { flex: '1 1 auto' },
});

/** What someone else set, small beside its name, over the card where the picture is chosen. */
export const ThereNow = styled(Card)({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: 16,
  marginBottom: 20,
  padding: 16,
  '& img': { width: 72, height: 72, objectFit: 'contain' },
});

export const ThereNowText = styled('div')({ display: 'grid', gap: 4, flex: '1 1 160px' });

export const Small = styled('span')(({ theme }) => ({
  ...theme.typography.bodySm,
  color: theme.maker.text.secondary,
}));

export const Save = styled('div')(({ theme }) => ({
  display: 'grid',
  justifyContent: 'end',
  [theme.breakpoints.down('sm')]: { justifyContent: 'stretch' },
}));

/** The coach as learners see it: on dark glass, standing on the lower edge. */
export const Portrait = styled('div')(({ theme }) => ({
  display: 'grid',
  // One row as high as the box, so the whole portrait fits in it.
  gridTemplateRows: WHOLE,
  placeItems: 'end center',
  height: 290,
  overflow: 'hidden',
  color: theme.maker.text.onAction,
  background: theme.maker.rail.bg,
  borderRadius: 18,
  [theme.breakpoints.down('md')]: { height: 220 },
  '& img': {
    display: 'block',
    width: '100%',
    height: '100%',
    objectFit: 'contain',
    objectPosition: 'bottom',
  },
  '& span': { ...theme.typography.h1, alignSelf: 'center' },
}));

export const LinkRow = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr) auto',
  gap: 12,
  alignItems: 'start',
  // Beside the field and not beside its label.
  '& > :last-child': { marginTop: 23 },
  [theme.breakpoints.down('sm')]: {
    gridTemplateColumns: WHOLE,
    '& > :last-child': { marginTop: 0 },
  },
}));
