'use client';
import { styled, type Theme } from '@mui/material/styles';

const line = (theme: Theme): string => '1px solid ' + theme.maker.border.default;

export const Nav = styled('nav')(({ theme }) => ({
  color: theme.maker.text.primary,
  '& button, & summary': {
    display: 'block',
    width: '100%',
    minHeight: 44,
    textAlign: 'start',
    font: 'inherit',
    color: 'inherit',
    cursor: 'pointer',
    border: 0,
    background: 'transparent',
    padding: '8px 10px',
    overflowWrap: 'anywhere',
    borderRadius: 8,
    '&:focus-visible': { outline: '2px solid ' + theme.maker.border.focused },
    '&:hover, &[aria-current]': {
      background: theme.maker.surface.overlay,
      textDecoration: 'underline',
    },
  },
  '& [aria-current]': { fontWeight: 700, boxShadow: 'inset 3px 0 currentColor' },
  marginBottom: 16,
  '& summary': { display: 'list-item', boxSizing: 'border-box' },
  '& small': {
    display: 'block',
    marginBlock: 8,
    ...theme.typography.bodySm,
    '@media (max-width:600px), (hover:none) and (pointer:coarse)': { display: 'none' },
  },
  '@media print': { display: 'none' },
}));
export const Turns = styled(Nav)(({ theme }) => ({
  display: 'grid',
  gap: 8,
  marginBlock: 16,
  '& button': {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    border: line(theme),
    justifyContent: 'start',
  },
  '& [data-next]': { justifyContent: 'end', textAlign: 'end' },
  '& svg': { flexShrink: 0 },
  '@media (min-width:601px)': {
    gridTemplateColumns: 'repeat(2,minmax(0,1fr))',
    '& [data-next]': { gridColumn: 2 },
  },
  '@media print': { display: 'none' },
}));

/** What a reader can press on a branching page: plain lines, like a list. */
export const Ways = styled(Nav)(({ theme }) => ({
  marginBlock: 24,
  '& button': { borderTop: line(theme), borderRadius: 0 },
  '& button:last-child': { borderBottom: line(theme) },
  '& [data-soft]': { color: theme.maker.text.secondary },
}));

export const Heading = styled('h2')({ overflowWrap: 'anywhere', scrollMarginBlockStart: 96 });
