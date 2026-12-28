'use client';

import { styled, type CSSObject, type Theme } from '@mui/material/styles';
import { IconTile } from '@open-lms/maker-ui';

/** The number's circle, and the line of the title beside it: as high as each other. */
export const NUMBER_SIZE = 28;
/** Room for "Copy link" with its icon, so that the button of each step is as wide. */
const COPY_WIDTH = 136;

export const Steps = styled('ol')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.sm + theme.maker.space.xs,
  margin: 0,
  padding: 0,
  listStyle: 'none',
  '&[data-layout="row"]': {
    gap: theme.maker.space.md,
    [theme.breakpoints.up('sm')]: { gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' },
  },
}));

export const Step = styled('li')(({ theme }) => ({
  ...theme.typography.bodySm,
  display: 'grid',
  gridTemplateColumns: 'auto minmax(0, 1fr)',
  alignItems: 'start',
  columnGap: theme.maker.space.md,
}));

/** The tile behind the icon of a heading, round and with a number in it. */
export const Number = styled(IconTile)(({ theme }) => ({
  ...theme.typography.label,
  borderRadius: theme.maker.corner.pill,
}));

export const Title = styled('strong')(({ theme }) => ({
  ...theme.typography.fieldValue,
  display: 'block',
  color: theme.maker.text.primary,
  fontWeight: theme.typography.fontWeightMedium,
  lineHeight: `${NUMBER_SIZE}px`,
}));

export const Detail = styled('span')(({ theme }) => ({
  display: 'block',
  color: theme.maker.text.secondary,
  textWrap: 'balance',
}));

/** On a phone the button that copies is as wide as what it copies, and under it. */
export const fullCopyOnPhone = (theme: Theme): CSSObject => ({
  '& button': {
    minWidth: COPY_WIDTH,
    [theme.breakpoints.down('sm')]: { flexBasis: '100%' },
  },
});

export const ToCopy = styled('div')(({ theme }) => ({
  marginTop: theme.maker.space.xs,
  ...fullCopyOnPhone(theme),
}));
