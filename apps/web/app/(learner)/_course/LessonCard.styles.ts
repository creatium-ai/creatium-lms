'use client';

import { styled } from '@mui/material/styles';
import { BELOW_TABLET, GLASS } from './Outline.styles';
import { TEAL, tealAt } from './tones';

const SOFT = 'var(--ink-soft)';

/** No blur here: it would hold the buttons that a phone keeps at the bottom of its screen. */
export const Card = styled('section')({
  boxSizing: 'border-box',
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr) auto',
  gap: '8px 24px',
  alignItems: 'center',
  minWidth: 0,
  padding: 24,
  ...GLASS,
  borderRadius: 'var(--stage-corner)',
  [BELOW_TABLET]: { gridTemplateColumns: 'minmax(0, 1fr)', padding: 20 },
});

/** What the lesson is called, and where the learner is in it. */
export const About = styled('div')({
  minWidth: 0,
  fontSize: 13,
  lineHeight: '18px',
  color: SOFT,
  overflowWrap: 'anywhere',
  '& h1': {
    margin: 0,
    fontSize: 22,
    fontWeight: 500,
    lineHeight: '30px',
    letterSpacing: '-0.025em',
    color: TEAL,
  },
  '& p': { margin: 0 },
  '& * + p': { marginTop: 6 },
  '& p strong': { fontWeight: 600, color: TEAL },
  // As tall as a thumb needs, without the room that takes.
  '& > div:has(b)': { marginBlock: '-4px -12px' },
  [BELOW_TABLET]: { '& h1': { fontSize: 19, lineHeight: '26px' } },
});

/** One short line, which opens for how the lesson is completed. */
export const Rule = styled('details')(({ theme }) => ({
  marginTop: 6,
  '& summary': {
    position: 'relative',
    display: 'inline-flex',
    alignItems: 'center',
    gap: 8,
    listStyle: 'none',
    cursor: 'pointer',
    borderRadius: theme.maker.corner.controlSm,
  },
  // The line is slim to look at, and large enough for a thumb.
  '& summary::after': { position: 'absolute', inset: '-13px 0', content: '""' },
  '& summary::-webkit-details-marker': { display: 'none' },
  '& summary:focus-visible': {
    outline: `2px solid ${theme.maker.border.focused}`,
    outlineOffset: 2,
  },
  '& summary > span': {
    boxSizing: 'border-box',
    display: 'grid',
    placeItems: 'center',
    width: 18,
    height: 18,
    color: 'var(--teal-mid)',
    border: `1px solid ${tealAt(28)}`,
    borderRadius: '50%',
  },
  '&[open] summary > span': { rotate: '180deg' },
}));
