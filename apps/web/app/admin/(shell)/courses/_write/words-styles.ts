'use client';

import { styled, type CSSObject, type Theme } from '@mui/material/styles';
import { wordsOn } from '../../../../_brand/color';
import { beside } from '../../../../_page/beside';
import { pageText } from '../../../../_page/page-styles';
import { writtenBoxes } from './node-styles';
import { NARROW, TARGET } from './write-styles';

/** Under the tools of a table. */
const roomForColors = (theme: Theme): CSSObject => ({
  '&:has([data-coloring]) .ProseMirror > .tableWrapper.is-here': {
    marginBottom: 112,
    [theme.breakpoints.down('sm')]: { marginBottom: 258 },
  },
});

const footnoteNumbers = (theme: Theme): CSSObject => ({
  '& [data-footnote]::before': {
    content: 'var(--footnote-number)',
    fontWeight: 600,
    color: theme.maker.scale.teal['700'],
  },
});

const foundWords = (theme: Theme): CSSObject => ({
  '& .is-found': { background: theme.maker.scale.gold['100'] },
  '& .is-now': {
    background: theme.maker.scale.gold['400'],
    color: wordsOn(theme.maker.scale.gold['400']),
  },
});

/** The page while it is written: as it is read, with what only its author sees. */
export const Words = styled('div')(({ theme }) => ({
  position: 'relative',
  ...roomForColors(theme),
  // Keep the draft in the normal flow so even a long preview stays on the sheet.
  '&:has([data-page-draft]) .ProseMirror': { minHeight: 'auto' },
  '& .ProseMirror': {
    ...pageText(theme),
    minHeight: 'var(--words-height, 46dvh)',
    outline: 0,
    ...writtenBoxes(theme),
    ...beside(theme, (figure) => `.node-image:has(> ${figure})`),
    ...footnoteNumbers(theme),
    '& [data-part]': { borderRadius: 4, cursor: 'pointer' },
    '& [data-part][data-chosen]': {
      outline: `2px solid ${theme.maker.scale.gold['400']}`,
      outlineOffset: 2,
    },
    ...foundWords(theme),
    '& figure': { margin: '1.5em 0' },
    '& figure[data-side]': { [theme.breakpoints.up('sm')]: { margin: 0 } },
    '& figure[data-chosen] > :first-child': {
      outline: `3px solid ${theme.maker.scale.gold['400']}`,
      outlineOffset: 2,
    },
    '& > .is-empty:only-child::before': {
      content: 'attr(data-placeholder)',
      float: 'left',
      height: 0,
      color: theme.maker.text.secondary,
      pointerEvents: 'none',
    },
    // The button to add something is at the start of the line, where there is one.
    [NARROW]: {
      '& > .is-here:not(.tableWrapper)': {
        paddingInlineStart: `var(--add-room, ${TARGET + 12}px)`,
      },
    },
  },
}));
