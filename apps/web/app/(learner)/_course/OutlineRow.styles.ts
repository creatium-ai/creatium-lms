'use client';

import { styled, type Theme } from '@mui/material/styles';
import { ShellLink } from '../../admin/_ui/parts';
import { ON_TEAL, TEAL } from './tones';

const focusRing = (theme: Theme) => ({
  outline: `2px solid ${theme.maker.border.focused}`,
  outlineOffset: -2,
});

const line = {
  boxSizing: 'border-box' as const,
  display: 'flex',
  alignItems: 'center',
  gap: 12,
  width: '100%',
  minHeight: 48,
  padding: '8px 12px',
  borderRadius: 12,
};

/** The name of a module, which opens and closes its list, and how many of its items are done. */
export const ModuleTitle = styled('h3')(({ theme }) => ({
  margin: 0,
  fontSize: 16,
  fontWeight: 500,
  lineHeight: '22px',
  letterSpacing: '-0.02em',
  color: TEAL,
  '& > *': line,
  '& button': {
    font: 'inherit',
    letterSpacing: 'inherit',
    color: 'inherit',
    textAlign: 'start',
    cursor: 'pointer',
    background: 'none',
    border: 0,
  },
  '& button:hover': { background: 'var(--hover)' },
  '& button:focus-visible': focusRing(theme),
  '& svg': { flex: 'none', color: theme.maker.text.secondary },
  '& [aria-expanded="true"] svg': { rotate: '180deg' },
}));

/** The room of a row that is not a link yet, while the page loads. */
export const RowBox = styled('div')(line);

export const Row = styled(ShellLink)(({ theme }) => ({
  ...line,
  color: TEAL,
  textDecoration: 'none',
  '&[data-done="true"]': { color: theme.maker.text.secondary },
  '&:hover': { background: 'var(--hover)' },
  '&[aria-current]': {
    '--track': 'rgb(255 255 255 / 25%)',
    '--ring': 'var(--gold-on-teal, var(--gold-soft))',
    color: 'var(--on-here, var(--on-teal))',
    fontWeight: 500,
    background: 'var(--here, var(--teal))',
  },
  '&:focus-visible': { ...focusRing(theme), outlineOffset: 2 },
}));

export const Name = styled('span')({
  flex: 1,
  minWidth: 0,
  fontSize: 15.5,
  lineHeight: '22px',
  overflowWrap: 'anywhere',
});

/** The few words at the end of a line: a count, a percent or a kind. */
export const Aside = styled('small')(({ theme }) => ({
  flex: 'none',
  maxWidth: '45%',
  fontSize: 14,
  fontWeight: 400,
  lineHeight: '20px',
  letterSpacing: 0,
  textAlign: 'end',
  color: theme.maker.text.secondary,
  fontVariantNumeric: 'tabular-nums',
  '[aria-current] > &': { color: 'inherit' },
  // On a phone a line is only its name.
  '@media (width < 700px)': { '&[data-kind]': { display: 'none' } },
}));

export const Tick = styled('span')({
  display: 'grid',
  flex: 'none',
  placeItems: 'center',
  width: 22,
  height: 22,
  color: ON_TEAL,
  background: TEAL,
  borderRadius: '50%',
  '[aria-current] > &': { color: TEAL, background: ON_TEAL },
});
