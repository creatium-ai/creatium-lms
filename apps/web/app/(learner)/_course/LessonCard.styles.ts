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
  gap: '8px 32px',
  alignItems: 'center',
  minWidth: 0,
  padding: '20px 24px',
  ...GLASS,
  borderRadius: 'var(--stage-corner)',
  [BELOW_TABLET]: { gridTemplateColumns: 'minmax(0, 1fr)', gap: 14 },
});

/** What the lesson is called, and where the learner is in it. */
export const About = styled('div')({
  minWidth: 0,
  fontSize: 14,
  lineHeight: '20px',
  color: SOFT,
  overflowWrap: 'anywhere',
  '& h1': {
    margin: 0,
    fontSize: 27,
    fontWeight: 500,
    lineHeight: '34px',
    letterSpacing: '-0.035em',
    color: TEAL,
  },
  '& p': { margin: '10px 0 0' },
  [BELOW_TABLET]: { '& h1': { fontSize: 22, lineHeight: '28px' } },
});

/** One short line, which opens for how the lesson is completed. */
export const Rule = styled('details')(({ theme }) => ({
  marginTop: 10,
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
  '& summary::after': { position: 'absolute', inset: '-12px 0', content: '""' },
  '& summary::-webkit-details-marker': { display: 'none' },
  '& summary:focus-visible': {
    outline: `2px solid ${theme.maker.border.focused}`,
    outlineOffset: 2,
  },
  '& summary > span': {
    boxSizing: 'border-box',
    display: 'grid',
    placeItems: 'center',
    width: 20,
    height: 20,
    color: 'var(--teal-mid)',
    border: `1px solid ${tealAt(28)}`,
    borderRadius: '50%',
  },
  '&[open] summary > span': { rotate: '180deg' },
}));
