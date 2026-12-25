'use client';

import { styled } from '@mui/material/styles';
import { PHONE_CONTENT } from '../../../../_list/styles';
import { AVATAR, PlaceLink, Sentence } from '../../../../_ui/ActivityParts';
import { MIN_TOUCH_TARGET, touchArea } from '../../../../_ui/touch';

const PHONE_LINE = 28;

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

/** The records of the page, by day. */
export const Days = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.md,
  minWidth: 0,
  '&[aria-busy="true"]': { opacity: 0.55 },
}));

export const Day = styled('section')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.xs,
  minWidth: 0,
}));

export const DayName = styled('h2')(({ theme }) => ({
  ...theme.typography.label,
  margin: 0,
  color: theme.maker.scale.teal['700'],
}));

export const Records = styled('ul')(({ theme }) => ({
  margin: 0,
  padding: `${theme.maker.space.xxs}px 22px`,
  listStyle: 'none',
  [PHONE_CONTENT]: { paddingInline: theme.maker.space.md },
}));

const ROW_ROOM = 12;

export const Record = styled('li')({
  display: 'grid',
  gridTemplateColumns: `${AVATAR}px minmax(0, 1fr)`,
  alignItems: 'center',
  columnGap: 13,
  minWidth: 0,
  [PHONE_CONTENT]: { alignItems: 'start', '& > :first-child': { marginTop: ROW_ROOM } },
});

/** The words and the time. The line between two rows starts here, not under the initials. */
export const Said = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr) auto',
  alignItems: 'center',
  columnGap: theme.maker.space.md,
  minWidth: 0,
  minHeight: AVATAR + 2 * ROW_ROOM,
  paddingBlock: ROW_ROOM,
  boxSizing: 'border-box',
  'li + li > &': { borderTop: `1px solid ${theme.maker.border.default}` },
  [PHONE_CONTENT]: {
    alignItems: 'start',
    columnGap: theme.maker.space.xs,
  },
}));

const LINK_ROOM = 4;

/** The sentence. On a phone there is room for a thumb around a name, and no two names share it. */
export const Words = styled(Sentence)({
  [PHONE_CONTENT]: {
    lineHeight: `${PHONE_LINE}px`,
    '& a': { paddingBlock: LINK_ROOM },
  },
});

/** Who did it: as dark as a name with no page, and a link all the same. */
export const WhoLink = styled(PlaceLink)(({ theme }) => ({
  color: theme.maker.text.primary,
  '&:hover': { color: theme.maker.text.primary },
}));

/** What the sentence does not say. */
export const Quiet = styled('span')(({ theme }) => ({ color: theme.maker.text.secondary }));

export const Time = styled('span')(({ theme }) => ({
  ...theme.typography.bodySm,
  color: theme.maker.text.secondary,
  whiteSpace: 'nowrap',
  [PHONE_CONTENT]: { lineHeight: `${PHONE_LINE}px` },
}));
