'use client';

import { styled } from '@mui/material/styles';
import { PictureLine, RowFacts } from '../../_list/row-styles';
import { Head } from '../../_person/layout';

const COMPACT = '@container page (max-width: 719.95px)';
const FACE = '36px';

export const MemberLine = styled(PictureLine)({
  gridTemplateColumns: `${FACE} minmax(210px, 1fr) minmax(0, auto) auto`,
  gridTemplateAreas: '"face who facts menu"',
  '& > span:first-of-type': { gridArea: 'face' },
  [COMPACT]: {
    gridTemplateColumns: `${FACE} minmax(0, 1fr) auto`,
    gridTemplateAreas: '"face who menu" "face facts menu"',
  },
});

export const MemberFacts = styled(RowFacts)({
  justifyItems: 'end',
  rowGap: 2,
  // Nobody can be removed from this row, so there is no gap for a menu either.
  '&:last-child': { marginInlineEnd: -14 },
  [COMPACT]: { justifyItems: 'start' },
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

/** The name and the buttons, which go under it where there is no room beside it. */
export const HeadRow = styled(Head)({
  flexWrap: 'wrap',
  '& > div:first-of-type': { flex: '1 1 14rem' },
});

export const HeadActions = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  gap: theme.maker.space.xs,
}));

/** What came of giving a course. It takes no room until there is something to say. */
export const SaidRow = styled('div')(({ theme }) => ({
  '& > :not(:empty)': { marginTop: theme.maker.space.xs },
}));
