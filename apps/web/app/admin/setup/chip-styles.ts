'use client';

import { styled } from '@mui/material/styles';
import { INK, SETUP, SOFT } from '../_look/words';
import { PHONE } from './setup-styles';

const BORDER_BOX = 'border-box';

/** The line under the box. The box is lower by its height, so the card keeps its size. */
export const Hint = styled('p')({
  margin: '5px 0 0',
  color: SOFT,
  fontSize: 13,
  lineHeight: '19px',
  overflowWrap: 'anywhere',
  '&[data-bad]': { color: SETUP.goldInk },
});

/** Where the next address is typed. Only the example in it may take two lines. */
const FIELD = {
  flex: 1,
  minWidth: 140,
  height: 34,
  boxSizing: BORDER_BOX,
  padding: '5px 6px',
  whiteSpace: 'pre',
  overflow: 'hidden',
  resize: 'none',
  '&:placeholder-shown': { height: 58, whiteSpace: 'pre-wrap' },
  border: 0,
  outline: 0,
  background: 'none',
  color: 'inherit',
  font: 'inherit',
  lineHeight: '24px',
} as const;

/** Looks like one big field: the chips, then the place to type the next address. */
export const Box = styled('div')(({ theme: { maker } }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignContent: 'flex-start',
  gap: 8,
  boxSizing: BORDER_BOX,
  height: 'calc(clamp(150px, 32dvh, 232px) - 24px)',
  padding: 14,
  overflow: 'auto',
  border: `1px solid ${SETUP.fieldLine}`,
  borderRadius: 15,
  background: maker.scale.paper.white,
  cursor: 'text',
  '&:focus-within': { outline: `2px solid ${maker.border.focused}`, outlineOffset: -1 },
  '& > ul': { display: 'contents', listStyle: 'none' },
  '& > textarea': {
    ...FIELD,
    '&::placeholder': { color: maker.input.color.placeholder, opacity: 1 },
  },
  [PHONE]: {
    // Grows with the addresses, up to four and the next one.
    height: 'auto',
    minHeight: 170,
    maxHeight: 232,
    fontSize: 16,
    borderRadius: 17,
    '& > textarea': { fontSize: 16 },
  },
}));

export const Chip = styled('li')(({ theme: { maker } }) => ({
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
  boxSizing: BORDER_BOX,
  maxWidth: '100%',
  minHeight: 34,
  padding: '0 6px 0 14px',
  borderRadius: 999,
  background: SETUP.chip,
  color: INK,
  fontSize: 13.5,
  '&[data-bad]': {
    background: maker.scale.paper.white,
    border: `1px dashed ${SETUP.goldInk}`,
    color: SETUP.goldInk,
  },
  '& > button': {
    display: 'grid',
    placeItems: 'center',
    flex: 'none',
    position: 'relative',
    width: 24,
    height: 24,
    padding: 0,
    border: 0,
    borderRadius: 999,
    background: 'none',
    color: SOFT,
    cursor: 'pointer',
    '&:focus-visible': { outline: `2px solid ${maker.border.focused}` },
  },
  [PHONE]: {
    fontSize: 14,
    // Room for a finger, which moves nothing.
    '& > button::after': { content: '""', position: 'absolute', inset: -10 },
  },
}));
