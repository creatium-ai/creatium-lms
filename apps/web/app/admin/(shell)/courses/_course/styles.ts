'use client';

import { styled } from '@mui/material/styles';
import { PageStack } from '../../../_ui/parts';

/** The space between the parts of the page on a phone, and how much closer the picture is there. */
const PHONE = { gap: 14, closer: 8 };

export const Wrap = styled('span')({ overflowWrap: 'anywhere' });

export const CoursePage = styled(PageStack)(({ theme }) => ({
  width: '100%',
  maxWidth: 1100,
  marginInline: 'auto',
  // One long word in a title breaks, in the trail too, and does not make the page wider.
  gridTemplateColumns: 'minmax(0, 1fr)',
  '& > nav': { overflowWrap: 'anywhere' },
  [theme.breakpoints.down('sm')]: { rowGap: PHONE.gap },
}));

/** The way back. A phone has the page's name right under it, so only "Courses" is left there. */
export const Top = styled('div')(({ theme }) => ({
  minWidth: 0,
  [theme.breakpoints.down('sm')]: {
    margin: `-20px 0 -${PHONE.closer}px`,
    '& > nav li + li': { display: 'none' },
    '& > nav a': { paddingInline: 0, fontSize: 13 },
    // The empty second part keeps the arrow out of the link's name.
    '& > nav a::before': { content: ['"\u2039"', '"\u2039" / ""'], marginRight: 6 },
  },
}));

export const Standing = styled('div')(({ theme }) => ({
  ...theme.typography.bodySm,
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: theme.maker.space.xs,
  color: theme.maker.text.secondary,
}));

/** What is in the way and what came of a change. An empty message takes no room. */
export const Messages = styled('div')(({ theme }) => ({
  minWidth: 0,
  '& > :not(:empty)': { marginTop: theme.maker.space.md },
}));

/** The messages above the page's own parts, with the same space under them as above them. */
export const TopMessages = styled(Messages)(({ theme }) => {
  const { lg, md } = theme.maker.space;
  const says = '&:has(> :not(:empty))';
  return {
    [says]: { marginBottom: `calc(${md}px - var(--maker-page-gap, ${lg}px))` },
    [theme.breakpoints.down('sm')]: {
      [says]: { marginBottom: md - PHONE.gap + PHONE.closer },
    },
  };
});
