'use client';

import { styled } from '@mui/material/styles';
import { Lozenge } from '@open-lms/maker-ui';
import { PHONE_CONTENT } from '../../../_list/styles';
import { Card } from '../../../_ui/parts';

// Under this the facts go below the name, so an ordinary email keeps its room.
const COMPACT = '@container page (max-width: 719.95px)';
const FACE = 36;
const GAP = 14;
const SIDE = 22;

/** The card the rows are on. A phone draws them on the page itself. */
export const ListCard = styled(Card)({
  '&[aria-busy="true"]': { opacity: 0.55 },
  [PHONE_CONTENT]: { border: 0, borderRadius: 0, background: 'none' },
});

/** A row that opens as a whole. The line above it starts at the text, not at the picture. */
export const PictureLine = styled('li')(({ theme }) => ({
  position: 'relative',
  display: 'grid',
  alignItems: 'center',
  columnGap: GAP,
  minWidth: 0,
  minHeight: 68,
  padding: `12px ${SIDE}px`,
  '& + &::before': {
    content: '""',
    position: 'absolute',
    top: 0,
    left: SIDE + FACE + GAP,
    right: SIDE,
    height: 1,
    background: `color-mix(in srgb, ${theme.maker.scale.teal['700']} 8%, transparent)`,
  },
  '&:hover': { background: `color-mix(in srgb, ${theme.maker.scale.teal['700']} 3%, transparent)` },
  [PHONE_CONTENT]: {
    paddingInline: 0,
    '& + &::before': { left: FACE + GAP, right: 0 },
    '&:hover': { background: 'none' },
  },
}));

export const PersonLine = styled(PictureLine)({
  gridTemplateColumns: `${FACE}px minmax(210px, 1fr) minmax(0, auto) auto auto`,
  gridTemplateAreas: '"face who facts roles menu"',
  '& > span:first-of-type': { gridArea: 'face' },
  '&[data-over]': { gridTemplateAreas: '"face who facts roles menu" "face who facts over menu"' },
  [COMPACT]: {
    gridTemplateColumns: `${FACE}px minmax(0, 1fr) auto auto`,
    gridTemplateAreas: '"face who roles menu" "face facts facts menu"',
    // The width of the row, as beside the facts the names of teams would take many lines.
    '&[data-over]': {
      gridTemplateAreas: '"face who roles menu" "face over over menu" "face facts facts menu"',
    },
  },
});

export const RowWho = styled('div')({ gridArea: 'who', display: 'grid', minWidth: 0 });

export const RowFacts = styled('div')(({ theme }) => ({
  ...theme.typography.bodySm,
  gridArea: 'facts',
  display: 'grid',
  minWidth: 0,
  textAlign: 'end',
  color: theme.maker.text.secondary,
  marginInlineEnd: 6,
  [COMPACT]: { ...theme.typography.caption, marginTop: 2, textAlign: 'start' },
}));

export const FactLine = styled('span')({
  minWidth: 0,
  overflowWrap: 'anywhere',
  '& > span': { font: 'inherit' },
});

export const RowRoles = styled('div')({
  gridArea: 'roles',
  display: 'flex',
  flexWrap: 'wrap',
  justifyContent: 'flex-end',
  gap: 6,
  maxWidth: 220,
  // No menu after it, so no gap for one either.
  '&:last-child, &:has(+ [data-teams]:last-child)': { marginInlineEnd: -GAP },
  [COMPACT]: { maxWidth: 110 },
});

/** Under the roles; on a narrow page under the name, over the facts. */
export const RoleTeams = styled('div')(({ theme }) => ({
  ...theme.typography.caption,
  gridArea: 'over',
  display: 'grid',
  justifySelf: 'end',
  maxWidth: 220,
  marginTop: 4,
  textAlign: 'end',
  color: theme.maker.text.secondary,
  '&:last-child': { marginInlineEnd: -GAP },
  [COMPACT]: { justifySelf: 'start', maxWidth: 'none', marginTop: 2, textAlign: 'start' },
}));

/** One role: teal for an admin, gold for everyone else. The word says which it is. */
export const RolePill = styled(Lozenge)(({ theme: { maker } }) => ({
  '&&': {
    background: `color-mix(in srgb, ${maker.scale.gold['100']} 60%, transparent)`,
    boxShadow: 'none',
    color: maker.scale.gold['800'],
  },
  '&&[data-admin]': { background: maker.scale.teal['100'], color: maker.scale.teal['700'] },
}));

/** Above the row's own link, which covers all of the row. */
export const RowMenu = styled('div')({ gridArea: 'menu', position: 'relative', zIndex: 1 });
