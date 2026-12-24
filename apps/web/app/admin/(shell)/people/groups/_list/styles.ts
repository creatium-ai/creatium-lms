'use client';

import { styled } from '@mui/material/styles';
import { PHONE_CONTENT } from '../../../../_list/styles';
import { PictureLine } from '../../_list/row-styles';

export const GroupLine = styled(PictureLine)(({ theme }) => ({
  gridTemplateColumns: '36px minmax(0, 1fr) auto',
  gridTemplateAreas: '"face who go"',
  '& > svg': { color: theme.maker.text.secondary },
}));

/** A small search at the end of its row; as wide as the page on a phone. */
export const SmallSearch = styled('div')({
  display: 'grid',
  justifySelf: 'end',
  width: 235,
  maxWidth: '100%',
  [PHONE_CONTENT]: { justifySelf: 'stretch', width: 'auto' },
});
