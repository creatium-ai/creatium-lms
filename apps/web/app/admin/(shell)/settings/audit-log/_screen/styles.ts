'use client';

import { styled } from '@mui/material/styles';
import { PHONE_CONTENT } from '../../../../_list/styles';
import { MIN_TOUCH_TARGET, touchArea } from '../../../../_ui/touch';

const WRAP = 'anywhere';

const CHIP_HEIGHT = 32;
const CHIP_MAX_WIDTH = 320;

/** Small chips, as many to a line as fit. */
export const Filters = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: `${theme.maker.space.sm}px ${theme.maker.space.xs}px`,
  minWidth: 0,
  '& > *': { position: 'relative', maxWidth: `min(100%, ${CHIP_MAX_WIDTH}px)` },
  // The label is for screen readers: the chip itself says what it narrows by.
  '& [id$="-label"]': {
    position: 'absolute',
    width: 1,
    height: 1,
    overflow: 'hidden',
    clipPath: 'inset(50%)',
    whiteSpace: 'nowrap',
  },
  '& button[aria-haspopup]': {
    ...theme.typography.caption,
    ...touchArea(CHIP_HEIGHT),
    gap: theme.maker.space.xxs,
    minWidth: 0,
    height: CHIP_HEIGHT,
    padding: `0 ${theme.maker.space.xs}px 0 ${theme.maker.space.sm}px`,
    borderRadius: CHIP_HEIGHT / 2,
    fontWeight: theme.typography.fontWeightMedium,
  },
}));

/** Taller than the chips beside it, for a thumb, without making their row taller. */
export const Clear = styled('div')(({ theme }) => ({
  margin: `${(CHIP_HEIGHT - MIN_TOUCH_TARGET) / 2}px ${theme.maker.space.xs}px`,
}));

/** The records: the region every admin list pages through, so a page change starts at its top. */
export { Results } from '../../../../_list/styles';

/** A name with no page to open, set like one that has. */
export const Name = styled('span')(({ theme }) => ({
  ...theme.typography.label,
  color: theme.maker.text.primary,
}));

export const Small = styled('span')(({ theme }) => ({
  ...theme.typography.bodySm,
  display: 'block',
  color: theme.maker.text.secondary,
  overflowWrap: WRAP,
}));

const FACE = 36;
const PHONE_LINE = 24;
const PHONE_ROOM = 6;
// What a name's tap area takes outside its own line, on the side with no other name.
const OUTSIDE = MIN_TOUCH_TARGET - PHONE_LINE - PHONE_ROOM;

export const Records = styled('ul')(({ theme }) => ({
  margin: 0,
  padding: `${theme.maker.space.xxs}px 22px`,
  listStyle: 'none',
  '&[aria-busy="true"]': { opacity: 0.55 },
  [PHONE_CONTENT]: { paddingInline: theme.maker.space.md },
}));

export const Record = styled('li')({
  display: 'grid',
  gridTemplateColumns: `${FACE}px minmax(0, 1fr)`,
  alignItems: 'center',
  columnGap: 13,
  minWidth: 0,
  [PHONE_CONTENT]: { alignItems: 'start', '& > :first-child': { marginTop: 14 } },
});

/** A dot for someone who is gone and has no name left to take initials from. */
export const NoFace = styled('span')(({ theme }) => ({
  width: FACE,
  height: FACE,
  borderRadius: '50%',
  background: theme.maker.scale.gold['100'],
}));

/** The words and the time. The line between two rows starts here, not under the initials. */
export const Said = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr) auto',
  alignItems: 'center',
  columnGap: theme.maker.space.md,
  minWidth: 0,
  paddingBlock: 12,
  'li + li > &': { borderTop: `1px solid ${theme.maker.border.default}` },
  [PHONE_CONTENT]: { alignItems: 'start', columnGap: theme.maker.space.xs },
}));

/**
 * One line of a row: a name and what goes with it. On a phone a name's tap area is taller than
 * its line: it grows up from the first line and down from the second, so two never share a spot.
 */
export const Line = styled('div')(({ theme }) => ({
  ...theme.typography.body,
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: '0 6px',
  minWidth: 0,
  overflowWrap: WRAP,
  '& a': { minHeight: PHONE_LINE },
  '&[data-quiet]': {
    gap: `0 ${theme.maker.space.sm}px`,
    '& a, & > span:first-of-type': { fontWeight: 450 },
  },
  [PHONE_CONTENT]: {
    paddingBlock: PHONE_ROOM,
    '& a': {
      position: 'relative',
      '&::after': {
        content: '""',
        position: 'absolute',
        inset: `-${OUTSIDE}px 0 -${PHONE_ROOM}px`,
      },
    },
    '& + & a::after': { inset: `-${PHONE_ROOM}px 0 -${OUTSIDE}px` },
  },
}));

/** What changed, beside the name; on a phone under it. */
export const Details = styled('span')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  gap: `0 ${theme.maker.space.sm}px`,
  minWidth: 0,
  [PHONE_CONTENT]: { display: 'grid', flexBasis: '100%' },
}));

export const Time = styled('span')(({ theme }) => ({
  ...theme.typography.bodySm,
  color: theme.maker.text.secondary,
  whiteSpace: 'nowrap',
  [PHONE_CONTENT]: { paddingTop: PHONE_ROOM + 2 },
}));
