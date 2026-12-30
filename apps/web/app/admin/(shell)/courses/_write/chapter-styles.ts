'use client';
import { styled } from '@mui/material/styles';
import { belowBarTop } from './below-bar';
import { Field } from './write-styles';

const responsive = {
  '@media (min-width:1280px)': {
    gridColumn: 1,
    gridRow: 1,
    marginInlineEnd: 12,
    position: 'sticky',
    top: belowBarTop,
    '& [data-list]': { maxHeight: `calc(100dvh - ${belowBarTop} - 260px)`, minHeight: 90 },
  },
  '@media (pointer:coarse)': {
    '& [data-row]': { gridTemplateColumns: '44px minmax(0,1fr)' },
    '& [data-row] button:first-of-type': { width: 44 },
  },
} as const;

export const Panel = styled('fieldset')(({ theme }) => ({
  ...theme.typography.bodySm,
  minWidth: 0,
  alignSelf: 'start',
  margin: '0 0 8px',
  '&:disabled button': { pointerEvents: 'none', opacity: 0.55 },
  background: theme.maker.surface.card,
  border: '1px solid ' + theme.maker.border.default,
  borderRadius: 16,
  padding: 10,
  '& summary': {
    cursor: 'pointer',
    fontWeight: 600,
    padding: 10,
    minHeight: 44,
    boxSizing: 'border-box',
  },
  '& button': { minHeight: 44 },
  '& [data-list] button:focus-visible': { outlineOffset: -2 },
  '& [data-module]': { marginBlock: 4 },
  '& [data-item]': { paddingInlineStart: 16 },
  '& [data-row]': {
    display: 'grid',
    gridTemplateColumns: '36px minmax(0,1fr)',
    alignItems: 'center',
    borderRadius: 10,
  },
  '& [data-active]': {
    background: theme.maker.surface.inset,
    boxShadow: 'inset 3px 0 ' + theme.maker.border.focused,
  },
  '& [data-row] button:last-child': {
    textAlign: 'start',
    overflowWrap: 'anywhere',
    color: theme.maker.text.primary,
  },
  '& [data-list]': { maxHeight: '28dvh', overflowY: 'auto' },
  ...responsive,
}));
export const Name = styled(Field)({
  width: '100%',
  height: 48,
  fontSize: 21,
  fontWeight: 600,
  marginBlock: '6px 12px',
  scrollMarginTop: 180,
});
