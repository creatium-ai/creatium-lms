'use client';

import { styled } from '@mui/material/styles';
import { Card } from '../../../_ui/parts';

// Under this the card of facts goes below what it stands beside.
const ONE_COLUMN = '@container page (max-width: 819.95px)';
const PHONE = '@container page (max-width: 559.95px)';
const SIDE_WIDTH = 283;
const FACE = 78;
const PHONE_FACE = 48;

/** The page of one person or one group. What is in it asks how wide it is. */
export const Page = styled('div')(({ theme }) => ({
  container: 'page / inline-size',
  display: 'grid',
  gap: `var(--maker-page-gap, ${theme.maker.space.lg}px)`,
  minWidth: 0,
}));

/** The way back, then who or what the page is about, close together. */
export const Top = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.sm,
  minWidth: 0,
}));

/** A face, a name with a line under it, and what can be done at the end. */
export const Head = styled('div')({
  display: 'flex',
  alignItems: 'center',
  gap: 20,
  minWidth: 0,
  '& > span:first-of-type': { flex: 'none', width: FACE, height: FACE, fontSize: 24 },
  '& > button': { flex: 'none' },
  [PHONE]: {
    // "Edit details" goes under the name where a word of it, or of the email, would not fit beside.
    flexWrap: 'wrap',
    gap: 10,
    '& > button': { paddingInline: 14 },
    '& > span:first-of-type': { width: PHONE_FACE, height: PHONE_FACE, fontSize: 17 },
  },
});

export const HeadText = styled('div')({
  flex: '1 1 0',
  minWidth: 0,
  [PHONE]: {
    flexBasis: 'min-content',
    // Beside a face. A group has none, and its name takes the whole line.
    'span ~ &': { maxWidth: `calc(100% - ${PHONE_FACE + 10}px)` },
    // Unlike "anywhere", this counts a whole word in the width asked for.
    '& > h1, & > p': { overflowWrap: 'break-word' },
  },
});

export const HeadName = styled('h1')(({ theme }) => ({
  ...theme.typography.pageTitle,
  margin: 0,
  color: theme.maker.scale.teal['700'],
  overflowWrap: 'anywhere',
  // A long email in place of a name: half of it fits a line, also beside "Edit details".
  '&[data-size="long"]': { [ONE_COLUMN]: { fontSize: 26 } },
  [PHONE]: {
    fontSize: 22,
    lineHeight: 1.25,
    letterSpacing: '-0.02em',
    '&[data-size="long"]': { fontSize: 'clamp(17px, 5.9cqi, 22px)' },
  },
}));

export const HeadLine = styled('p')(({ theme }) => ({
  ...theme.typography.body,
  margin: '4px 0 0',
  color: theme.maker.text.secondary,
  overflowWrap: 'anywhere',
  [PHONE]: { ...theme.typography.caption, marginTop: 2 },
}));

export const Columns = styled('div')({
  display: 'grid',
  gridTemplateColumns: `minmax(0, 1fr) ${SIDE_WIDTH}px`,
  alignItems: 'start',
  gap: 44,
  minWidth: 0,
  '&[data-single]': { gridTemplateColumns: 'minmax(0, 520px)' },
  [ONE_COLUMN]: { gridTemplateColumns: 'minmax(0, 1fr)', gap: 28 },
});

export const Main = styled('div')({ display: 'grid', gap: 28, minWidth: 0 });

/** Beside what the page is about: a card of facts, and what is seldom done in a box of its own. */
export const SideColumn = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.md,
  minWidth: 0,
}));

/** The facts about a person, one under the other, each with the way to change it. */
export const Side = styled(Card)(({ theme: { maker } }) => ({
  display: 'grid',
  gap: 20,
  minWidth: 0,
  padding: '26px 26px 22px',
  background: `linear-gradient(${maker.scale.paper.white} 40%, color-mix(in srgb, ${maker.scale.gold['100']} 60%, ${maker.surface.card}))`,
  [ONE_COLUMN]: { padding: '20px 18px' },
}));

export const Block = styled('section')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.sm,
  minWidth: 0,
}));

export const BlockTitle = styled('h2')(({ theme }) => ({
  ...theme.typography.sectionHeader,
  margin: 0,
  color: theme.maker.scale.teal['700'],
}));

/** A block's name with what changes it, which goes under a name that leaves it no room. */
export const BlockHead = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: theme.maker.space.xs,
  minWidth: 0,
}));

export const SideBlock = styled(Block)({ gap: 4 });

export const SideTitle = styled(BlockTitle)(({ theme }) => ({ ...theme.typography.cardTitle }));

/** For what is seldom done: plainer than the card of facts. */
export const PlainSide = styled(Side)({ background: 'none' });

/** What can be done from a card, as wide as it is. */
export const SideButtons = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.xs,
  marginTop: 10,
  minWidth: 0,
  '&:empty': { display: 'none' },
}));
