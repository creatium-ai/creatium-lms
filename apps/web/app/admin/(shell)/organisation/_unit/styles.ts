'use client';

import { styled } from '@mui/material/styles';
import { MIN_TOUCH_TARGET } from '../../../_ui/touch';
import { whenNarrow } from '../_tree/styles';

export const Row = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: theme.maker.space.xs,
  minWidth: 0,
}));

/** The team's name with its main button and menu, which go under a name too long to share a line. */
export const UnitTop = styled('section')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: `${theme.maker.space.xs}px ${theme.maker.space.sm}px`,
  minWidth: 0,
  overflowWrap: 'anywhere',
  '& > :first-child': { maxWidth: '100%' },
  '& > p': {
    ...theme.typography.body,
    flexBasis: '100%',
    order: 1,
    margin: 0,
    color: theme.maker.text.secondary,
  },
}));

/** The way back, its words in line with the page's left edge. */
export const Back = styled('div')(({ theme }) => ({ marginInlineStart: -theme.maker.space.sm }));

/** One line on a card of its own, over the people. */
export const LineCard = styled('section')(({ theme }) => ({
  minWidth: 0,
  padding: '10px 22px',
  border: `1px solid ${theme.maker.additive.card.edge}`,
  borderRadius: theme.maker.additive.card.corner,
  background: theme.maker.additive.card.surface,
  [theme.breakpoints.down('md')]: { padding: '6px 16px' },
}));

/** Names and their counts, side by side where there is room, so that many stay short. */
export const TeamList = styled('ul')(({ theme }) => ({
  listStyle: 'none',
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 260px), 1fr))',
  columnGap: theme.maker.space.lg,
  margin: 0,
  padding: 0,
  minWidth: 0,
}));

// The link fills the nearest positioned box, so all of the row opens the team.
export const TeamItem = styled('li')(({ theme }) => ({
  position: 'relative',
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'baseline',
  alignContent: 'center',
  columnGap: theme.maker.space.xs,
  minWidth: 0,
  minHeight: MIN_TOUCH_TARGET,
  overflowWrap: 'anywhere',
  // Nothing else in the row says that it opens something, and a thumb has no hover.
  '& > a': {
    color: theme.maker.scale.teal['700'],
    textDecoration: 'underline',
    textUnderlineOffset: 3,
  },
  '& > a:hover': { textDecorationThickness: 2 },
}));

/** Said on the card of a team with no one in it, at the height of a person's row. */
export const NoPeople = styled('p')(({ theme }) => ({
  ...theme.typography.body,
  margin: 0,
  paddingBlock: theme.maker.space.md,
  color: theme.maker.text.secondary,
}));

/** Beside the word People: the choice to list the teams inside too, and the search. */
export const PeopleTools = styled(Row)(({ theme }) => ({
  gap: `${theme.maker.space.xs}px ${theme.maker.space.md}px`,
  // A phone keeps the choice on the word's own line, and the search has the next.
  ...whenNarrow({ display: 'contents' }),
}));

/** The unit's change buttons, at the full touch size where a thumb is the pointer. */
export const Actions = styled(Row)(
  whenNarrow({
    '& > button': { minHeight: MIN_TOUCH_TARGET },
    // The plus, as on the other pages' main buttons.
    '& > button:not([aria-haspopup]) svg': { display: 'none' },
  }),
);

// It takes the focus when the row that held it is removed; it is not a control, so it draws no ring.
export const People = styled('ul')({
  listStyle: 'none',
  margin: 0,
  padding: 0,
  minWidth: 0,
  '&:focus': { outline: 'none' },
});

/** What ends a row. It sits over the row's link, so it is its own target. */
export const RowEnd = styled('span')({ position: 'relative' });

// The name's link fills the nearest positioned box, so the row is one: all of it opens the person.
export const PersonItem = styled('li')(({ theme }) => ({
  position: 'relative',
  display: 'grid',
  gridTemplateColumns: 'auto minmax(0, 1fr) auto',
  alignItems: 'center',
  gap: theme.maker.space.sm,
  minHeight: 64,
  paddingBlock: theme.maker.space.xs,
  boxSizing: 'border-box',
  overflowWrap: 'anywhere',
  '& + &': { borderTop: `1px solid ${theme.maker.border.default}` },
}));

export const PersonText = styled('div')({ display: 'grid', gap: 2, minWidth: 0 });

export const PersonName = styled('span')(({ theme }) => ({
  ...theme.typography.label,
  color: theme.maker.text.primary,
}));

/** Takes the focus when a unit opens; it is not a control, so it draws no ring. */
export const CardTop = styled('div')(({ theme }) => ({
  minWidth: 0,
  // Focus scrolls it to the top of the window, where the phone's bar would cover the way back.
  scrollMarginTop: theme.maker.additive.shell.phoneBarHeight + theme.maker.space.sm,
  '&:focus': { outline: 'none' },
}));

export const LoadingBox = styled('div')(({ theme }) => ({
  display: 'flex',
  justifyContent: 'center',
  padding: theme.maker.space.xl,
}));
