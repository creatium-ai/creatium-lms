'use client';

import { styled } from '@mui/material/styles';
import { ActionLink } from '../../admin/_ui/parts';
import { restingFrame } from './Video.styles';
import { TEAL } from './tones';

/** Above the player: the way back, quiet beside the lesson itself. */
export const Back = styled(ActionLink)({
  justifySelf: 'start',
  gap: 6,
  // Slim to look at, but as tall as a thumb needs: the room around it is less by as much.
  marginBlock: '-8px -20px',
  fontSize: 14,
  fontWeight: 500,
  lineHeight: '20px',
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
  // Empty it takes no place, but it stays for screen readers: they read out what comes into it.
  '&:not(:has(b, a))': { position: 'absolute' },
}));

/** Words of any length inside a row, such as a title in a link. */
export const AnyLength = styled('span')(({ theme }) => ({
  // The button type it may stand in is set for one line.
  lineHeight: theme.typography.bodySm.lineHeight,
  minWidth: 0,
  overflowWrap: 'anywhere',
}));

export const MidwayRoot = styled('div')({ '&:focus': { outline: 'none' } });
