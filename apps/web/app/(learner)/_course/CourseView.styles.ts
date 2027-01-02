'use client';

import { styled } from '@mui/material/styles';
import { ActionLink } from '../../admin/_ui/parts';
import { restingFrame } from './Video.styles';
import { TEAL } from './tones';

/** Above the player: the way back, quiet beside the lesson itself. */
export const Back = styled(ActionLink)({
  justifySelf: 'start',
  // One line, however long the name is: the arrow keeps its size and the name ends in "...".
  maxWidth: '100%',
  '& svg': { flexShrink: 0 },
  color: TEAL,
  textDecoration: 'none',
  '&:hover': { textDecoration: 'underline' },
});

export const Description = styled('p')(({ theme }) => ({
  ...theme.typography.body,
  margin: 0,
  maxWidth: '70ch',
  color: theme.maker.text.secondary,
  whiteSpace: 'pre-line',
  overflowWrap: 'anywhere',
  // A phone shows the lesson and what to press.
  [theme.breakpoints.down('sm')]: { display: 'none' },
}));

/** What stands in the place of the player, in the same frame. */
export const Panel = styled('div')(({ theme }) => restingFrame(theme));

export const PanelTitle = styled('h2')(({ theme }) => ({
  ...theme.typography.sectionTitle,
  margin: 0,
  color: TEAL,
  textWrap: 'balance',
}));

export const Lines = styled('div')(({ theme }) => ({
  ...theme.typography.body,
  display: 'grid',
  gap: theme.maker.space.xs,
  maxWidth: '52ch',
  color: theme.maker.text.secondary,
  overflowWrap: 'anywhere',
  textWrap: 'balance',
  '& p': { margin: 0 },
  [theme.breakpoints.down('sm')]: { '& [data-more]': { display: 'none' } },
}));

export const Actions = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  justifyContent: 'center',
  gap: theme.maker.space.sm,
  '& form': { display: 'contents' },
}));

export const Quiet = styled('p')(({ theme }) => ({
  ...theme.typography.bodySm,
  margin: 0,
  minHeight: '1.5em',
  color: theme.maker.text.secondary,
}));

/** Under the player: what it is called on the left, where to go next on the right. */
export const TitleRow = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: `${theme.maker.space.md}px ${theme.maker.space.lg}px`,
  minWidth: 0,
}));

export const Title = styled('div')(({ theme }) => ({
  flex: '1 1 260px',
  minWidth: 0,
  overflowWrap: 'anywhere',
  '& h1': {
    margin: 0,
    fontSize: 26,
    fontWeight: 500,
    lineHeight: 1.2,
    letterSpacing: 'var(--title-spacing, -0.04em)',
    color: TEAL,
    [theme.breakpoints.up('md')]: { fontSize: 30 },
  },
  '& p': { ...theme.typography.body, margin: '6px 0 0', color: theme.maker.text.secondary },
  '& p strong': { fontWeight: 600, color: TEAL },
}));

export const DoneBanner = styled('div')(({ theme }) => ({
  ...theme.typography.label,
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: theme.maker.space.xs,
  minHeight: 44,
  color: TEAL,
  '& b': { fontWeight: 600 },
  '& svg': { flex: 'none' },
}));

/** What the lesson came to, with the way on beside it. */
export const Outcome = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: `0 ${theme.maker.space.lg}px`,
  // In this row it stands beside the others, and not below a line: as much room above as under it.
  '& > [data-certificate]': { marginBlock: theme.maker.space.xxs },
  // Empty it takes no place, but it stays for screen readers: they read out what comes into it.
  '&:not(:has(b, a, [data-certificate]))': { position: 'absolute' },
}));

/** Words of any length inside a row, such as a title in a link. */
export const AnyLength = styled('span')(({ theme }) => ({
  // The button type it may stand in is set for one line.
  lineHeight: theme.typography.bodySm.lineHeight,
  minWidth: 0,
  overflowWrap: 'anywhere',
}));

export const OneLine = styled(AnyLength)({
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
});

/** What stopped is all the page has left to say, so the message stands in the middle of it. */
export const MidwayRoot = styled('div')({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr)',
  justifyItems: 'center',
  '&:focus': { outline: 'none' },
});
