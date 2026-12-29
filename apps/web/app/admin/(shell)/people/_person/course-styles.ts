'use client';

import { styled } from '@mui/material/styles';
import { Meter } from '@open-lms/maker-ui';
import { PHONE_CONTENT } from '../../../_list/styles';
import { PictureLine } from '../_list/row-styles';

const PICTURE = 72;

export const CourseLine = styled(PictureLine)({
  gridTemplateColumns: `${PICTURE}px minmax(0, 1fr) 128px 44px`,
  gridTemplateAreas: '"picture name bar share"',
  minHeight: 76,
  // The pictures are the start of the rows here, so the lines run under them.
  '& + &::before': { left: 22 },
  '& > img': {
    gridArea: 'picture',
    width: PICTURE,
    height: 45,
    objectFit: 'cover',
    borderRadius: 12,
  },
  [PHONE_CONTENT]: {
    gridTemplateColumns: `${PICTURE}px minmax(0, 1fr) 44px`,
    gridTemplateAreas: '"picture name name" "bar bar share"',
    rowGap: 6,
    '& + &::before': { left: 0 },
  },
});

export const Name = styled('div')(({ theme }) => ({
  ...theme.typography.label,
  gridArea: 'name',
  minWidth: 0,
  overflowWrap: 'anywhere',
  color: theme.maker.text.primary,
}));

export const Bar = styled(Meter)({ gridArea: 'bar' });

export const Share = styled('span')(({ theme }) => ({
  ...theme.typography.bodySm,
  gridArea: 'share',
  textAlign: 'end',
  fontVariantNumeric: 'tabular-nums',
  color: theme.maker.text.primary,
}));

export const List = styled('ul')({ margin: 0, padding: 0, listStyle: 'none' });
export const Note = styled('div')({ padding: '20px 22px' });
