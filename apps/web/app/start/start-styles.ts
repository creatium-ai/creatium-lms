'use client';

import { styled } from '@mui/material/styles';
import { QUIET_LINE, reach } from '../admin/_entry/entry-styles';
import { INK, SOFT } from '../admin/_look/words';

export const Fields = styled('div')({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr)',
  gap: 20,
  '@media (max-width: 859.95px) and (max-height: 720px)': { gap: 11 },
});

/** A button that reads as a link. */
export const TextButton = styled('button')(({ theme }) => ({
  ...reach(6),
  padding: '6px 0',
  border: 0,
  background: 'none',
  color: theme.maker.text.link,
  font: 'inherit',
  textDecoration: 'underline',
  textUnderlineOffset: 3,
  cursor: 'pointer',
  '&:disabled': { opacity: 0.6, cursor: 'default' },
  '&:focus-visible': {
    outline: `2px solid ${theme.maker.border.focused}`,
    outlineOffset: 2,
    borderRadius: 6,
  },
}));

/** The buttons and links under the main button: 18px from it, or 12 on a small phone. */
export const Foot = styled('div')(({ theme }) => ({
  ...theme.typography.bodySm,
  marginTop: -2,
  textAlign: 'center',
  color: SOFT,
  '& > [role="status"]:not(:empty)': { marginLeft: 14 },
  '@media (max-width: 859.95px) and (max-height: 720px)': { marginTop: 1 },
}));

export const OpenAddress = styled('div')({
  display: 'grid',
  gap: 12,
  marginTop: 20,
  '& > button': { justifySelf: 'start', minHeight: 44 },
  '@media (max-height: 720px)': { marginTop: 12 },
});

/** The address under the name: it is only said, and "Change" opens a field for it. */
export const Address = styled('div')({
  display: 'flex',
  alignItems: 'center',
  gap: 12,
  minWidth: 0,
  marginTop: 7,
  fontSize: 14,
  lineHeight: 1.55,
  fontWeight: 400,
  color: SOFT,
  // All of it is read out, and "Change" shows all of it.
  '& > span': { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  '& > button': { flex: 'none', padding: '3px 0', ...QUIET_LINE },
});

export const Code = styled('div')(({ theme }) => ({
  '&& [data-field-frame]': { height: 58, padding: 0 },
  '&& input': {
    padding: '0 0 0 0.42em',
    fontSize: 25,
    fontWeight: 500,
    letterSpacing: '0.42em',
    textAlign: 'center',
    color: theme.maker.surface.action,
    '&::placeholder': { fontWeight: 400 },
  },
}));

/** The address is the way to another one. It looks like the bold words it is, until it is used. */
export const Email = styled('button')(({ theme }) => ({
  ...reach(12),
  padding: 0,
  border: 0,
  background: 'none',
  color: INK,
  font: 'inherit',
  fontWeight: 500,
  textAlign: 'inherit',
  overflowWrap: 'anywhere',
  cursor: 'pointer',
  '&:hover, &:focus-visible': { textDecoration: 'underline', textUnderlineOffset: 3 },
  '&:focus-visible': {
    outline: `2px solid ${theme.maker.border.focused}`,
    outlineOffset: 2,
    borderRadius: 4,
  },
}));
