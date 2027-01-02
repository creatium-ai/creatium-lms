'use client';

import { styled } from '@mui/material/styles';
import { makerAdditiveTokens } from '@open-lms/maker-ui';
import { frameCorner } from '../../_ui/ContentFrame';

const { earth } = makerAdditiveTokens.appScale;

/**
 * An open document: warm paper with an edge of its own, and a line length that is easy to read.
 * A dark theme names its own sheet.
 */
export const Sheet = styled('article')(({ theme }) => ({
  boxSizing: 'border-box',
  minWidth: 0,
  padding: '44px clamp(22px, 6%, 72px)',
  background: `var(--page-sheet, ${earth['50']})`,
  border: `1px solid var(--page-sheet-edge, ${earth['200']})`,
  ...frameCorner(theme),
  '& > *': { maxWidth: 720, marginInline: 'auto' },
  // The frame is a panel already, so the page does not draw a second one in it.
  '&[data-framed]': { background: 'none', border: 0, borderRadius: 0 },
  '&:not([data-framed]) [data-table]': {
    background: `var(--page-sheet-table, ${theme.maker.scale.paper.white})`,
  },
  [theme.breakpoints.down('sm')]: { padding: '26px 20px' },
}));

export const Finish = styled('div')({ display: 'grid', justifyItems: 'center' });

/** Where a theme shows the lesson in a frame, nothing else on the screen says what it is called. */
export const FrameTitle = styled('p')(({ theme }) => ({
  marginBlock: '0 20px',
  fontSize: 30,
  fontWeight: 500,
  lineHeight: 1.25,
  color: theme.maker.text.primary,
  overflowWrap: 'anywhere',
  [theme.breakpoints.down('sm')]: { fontSize: 26 },
}));
