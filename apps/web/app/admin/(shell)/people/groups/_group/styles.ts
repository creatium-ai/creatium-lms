'use client';

import { styled } from '@mui/material/styles';
import { PictureLine } from '../../_list/row-styles';

const COMPACT = '@container page (max-width: 719.95px)';
const FACE = '36px';

export const MemberLine = styled(PictureLine)({
  gridTemplateColumns: `${FACE} minmax(210px, 1fr) minmax(0, auto) auto`,
  gridTemplateAreas: '"face who facts menu"',
  '& > span:first-of-type': { gridArea: 'face' },
  // Nobody can be removed from this row, so there is no gap for a button either.
  '& > :nth-of-type(2):last-child': { marginInlineEnd: -14 },
  [COMPACT]: {
    gridTemplateColumns: `${FACE} minmax(0, 1fr) auto`,
    gridTemplateAreas: '"face who menu" "face facts menu"',
  },
});

/** What is seldom changed about a group, at the end of its page. */
export const QuietActions = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'flex-start',
  gap: theme.maker.space.xs,
  minWidth: 0,
  // The words of the first button, not the room around them, line up with the list.
  '&:not(:has([data-open]))': { marginInlineStart: -12 },
  '& > section': { display: 'grid', gap: theme.maker.space.sm, minWidth: 0 },
  // A button keeps its whole words.
  '& > section > button': { minWidth: 'max-content' },
  // A form or a message takes the line for itself.
  '& > section[data-open], & > section:has([role="alert"], [role="status"])': { flex: '1 0 100%' },
}));
