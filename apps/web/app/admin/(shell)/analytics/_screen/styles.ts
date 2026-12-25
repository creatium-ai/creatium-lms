'use client';

import { styled } from '@mui/material/styles';
import { LineChartCard } from '@open-lms/maker-ui';
import { WARNING } from '../../../../_brand/warning';
import { Card, ShellLink } from '../../../_ui/parts';

export const WIDE = '@container page (min-width: 880px)';
const ROOMY = '@container page (min-width: 560px)';
// A card of bars may have half the page, so its rows ask how wide the card is.
const ROOMY_CARD = '@container bars (min-width: 400px)';
export const FADED = { opacity: 0.55 };

/** The page under its heading. The parts inside ask how wide it is, not the window. */
export const Page = styled('div')(({ theme }) => ({
  container: 'page / inline-size',
  display: 'grid',
  // The shell says how far apart the blocks of a page are.
  gap: `var(--maker-page-gap, ${theme.maker.space.xl}px)`,
  minWidth: 0,
}));

/** The teams beside the courses where both fit; one of them alone has the whole row. */
export const Parts = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 430px), 1fr))',
  gap: theme.maker.space.lg,
  minWidth: 0,
  // Side by side the two cards end together, with their notes on one line.
  '& > *': { gridTemplateRows: 'auto 1fr auto', alignContent: 'start' },
  '&:empty': { display: 'none' },
}));

export const BarsCard = styled(Card)(({ theme }) => ({
  container: 'bars / inline-size',
  display: 'grid',
  gap: theme.maker.space.sm,
  padding: '18px 20px',
  [ROOMY]: { padding: '20px 24px' },
}));

export const CardHead = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: theme.maker.space.xs,
  minHeight: 44,
}));

export const CardTitle = styled('h2')(({ theme }) => ({
  ...theme.typography.sectionTitle,
  margin: 0,
  color: theme.maker.scale.teal['700'],
}));

export const Small = styled('span')(({ theme }) => ({
  ...theme.typography.bodySm,
  color: theme.maker.text.secondary,
}));

export const Bars = styled('ul')(({ theme }) => ({
  listStyle: 'none',
  margin: 0,
  padding: 0,
  display: 'grid',
  // A short list beside a long one keeps its rows at their own height.
  alignContent: 'start',
  '& > li + li': { borderTop: `1px solid ${theme.maker.border.default}` },
  '&[aria-busy="true"]': FADED,
}));

/** A course: its name and count, then its bar and share. On a phone the bar goes under the name. */
export const Bar = styled('li')(({ theme }) => ({
  position: 'relative',
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr) 48px',
  alignItems: 'center',
  columnGap: theme.maker.space.md,
  rowGap: theme.maker.space.xs,
  minHeight: 56,
  paddingBlock: theme.maker.space.xs,
  [ROOMY_CARD]: { gridTemplateColumns: 'minmax(0, 2fr) minmax(0, 1fr) 48px' },
}));

export const BarText = styled('div')({
  gridColumn: '1 / -1',
  display: 'grid',
  minWidth: 0,
  [ROOMY_CARD]: { gridColumn: 'auto' },
});

export const BarLink = styled(ShellLink)(({ theme }) => ({
  ...theme.typography.label,
  justifySelf: 'start',
  color: theme.maker.text.primary,
  textDecoration: 'none',
  overflowWrap: 'anywhere',
  // The whole row opens the course, not only the letters of its name.
  '&::after': { content: '""', position: 'absolute', inset: 0 },
  '&:hover': { textDecoration: 'underline', textUnderlineOffset: 3 },
  '&:focus-visible': { outline: 'none' },
  '&:focus-visible::after': {
    outline: `2px solid ${theme.maker.border.focused}`,
    borderRadius: theme.maker.corner.controlSm,
  },
}));

export const Track = styled('span')(({ theme }) => ({
  display: 'block',
  height: 6,
  overflow: 'hidden',
  borderRadius: theme.maker.corner.pill,
  background: theme.maker.scale.paper['400'],
  '& > span': {
    display: 'block',
    height: '100%',
    borderRadius: 'inherit',
    background: theme.maker.scale.teal['600'],
  },
  '& > span[data-low="true"]': { background: WARNING.shape },
}));

export const Share = styled('span')(({ theme }) => ({
  ...theme.typography.label,
  textAlign: 'end',
  fontVariantNumeric: 'tabular-nums',
}));

/** The activity chart, with its name set as the other cards on the page have theirs. */
export const ActivityCard = styled(LineChartCard)(({ theme }) => ({
  // The flat card of the theme, which the chart's own frame does not use.
  '&&': {
    borderRadius: theme.maker.additive.card.corner,
    borderColor: theme.maker.additive.card.edge,
    background: 'transparent',
    backgroundImage: theme.maker.additive.card.surface,
  },
  '& h3': { ...theme.typography.sectionTitle, color: theme.maker.scale.teal['700'] },
  '&.is-busy': FADED,
}));
