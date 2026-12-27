'use client';

import { makerTokens } from '@open-lms/maker-ui';
import { styled } from '@mui/material/styles';

// Keep the editor surround separate from the warm paper used elsewhere.
const GROUND = makerTokens.teal['50'];
const TOOLS = makerTokens.paper.white;
const EDGE = makerTokens.border.default;
const MARGIN = makerTokens.teal['100'];
const PAGE = makerTokens.paper.white;

const NARROW = '@media (max-width: 799.95px)';
export const WIDE = '@media (min-width: 1280px)';

export const Frame = styled('div')(({ theme }) => ({
  background: GROUND,
  minHeight: '100dvh',
  color: theme.maker.text.primary,
}));

export const Header = styled('header')({
  position: 'sticky',
  top: 0,
  zIndex: 2,
  padding: '8px 16px 0',
  background: PAGE,
  '& [role="toolbar"]': {
    justifySelf: 'stretch',
    background: TOOLS,
    borderColor: 'transparent',
    padding: '4px 8px',
    gap: 4,
    '& [data-palette]': { gap: 6 },
    '@media (pointer: fine) and (min-width: 1280px)': {
      '& button': { width: 32, height: 32 },
      '& select': { height: 32 },
      '& svg': { width: 18, height: 18 },
    },
  },
  [NARROW]: {
    paddingInline: 10,
    '& [role="toolbar"]': { padding: '3px 4px', gap: 4 },
    '& [role="toolbar"] > select': { width: 'min(84px, 23vw)' },
  },
});

export const Top = styled('div')(({ theme }) => ({
  display: 'grid',
  alignItems: 'center',
  columnGap: 12,
  paddingBottom: 4,
  gridTemplateColumns: 'minmax(210px, 34ch) minmax(0, 1fr) auto',
  gridTemplateAreas: '"title state done" "menus menus done"',
  '& > textarea': {
    gridArea: 'title',
    width: '100%',
    minWidth: 0,
    fieldSizing: 'content',
    justifySelf: 'start',
    margin: 0,
    fontSize: 18,
    lineHeight: 1.25,
    padding: '3px 7px',
    letterSpacing: '-0.02em',
    maxHeight: 70,
    overflow: 'auto',
    borderRadius: 6,
    '&:focus': { outline: `2px solid ${theme.maker.border.focused}` },
  },
  '& > div:has([role="status"])': { minHeight: 0 },
  '@supports (field-sizing: content)': {
    '@media (min-width: 800px)': {
      gridTemplateColumns: 'fit-content(45%) minmax(0, 1fr) auto',
      '& > textarea': { width: 'auto', minWidth: '12ch', maxWidth: '100%' },
    },
  },
  [NARROW]: {
    gridTemplateColumns: 'auto minmax(0,1fr) auto',
    gridTemplateAreas: '"menus title done" "state state state"',
    columnGap: 4,
    '& > textarea': { fontSize: 16 },
    '& > div:has([role="status"]:empty:only-child)': { display: 'none' },
  },
}));

export const Menus = styled('nav')(({ theme }) => ({
  gridArea: 'menus',
  display: 'flex',
  gap: 1,
  '& > button': {
    ...theme.typography.bodySm,
    border: 0,
    color: 'inherit',
    background: 'transparent',
    height: 27,
    padding: '0 8px',
    borderRadius: 6,
    cursor: 'pointer',
    '&:hover,&[aria-expanded="true"]': { background: theme.maker.surface.overlay },
    '&:focus-visible': { outline: `2px solid ${theme.maker.border.focused}` },
  },
  '& > button[data-compact]': { display: 'none' },
  [NARROW]: {
    '& > button:not([data-compact])': { display: 'none' },
    '& > button[data-compact]': { display: 'block', height: 44 },
  },
}));

export const Ruler = styled('div')(({ theme }) => ({
  position: 'relative',
  margin: '0 auto',
  height: 24,
  maxWidth: 816,
  display: 'flex',
  alignItems: 'center',
  paddingInline: 96,
  overflow: 'hidden',
  '&::before': {
    content: '""',
    position: 'absolute',
    inset: '4px 0',
    background: `linear-gradient(90deg, ${MARGIN} 96px, ${PAGE} 96px calc(100% - 96px), ${MARGIN} calc(100% - 96px))`,
    borderBlock: `1px solid ${EDGE}`,
  },
  '&::after': {
    content: '""',
    position: 'absolute',
    inset: '9px 96px',
    opacity: 0.4,
    background: `repeating-linear-gradient(90deg, ${theme.maker.text.secondary} 0 1px, transparent 1px 12px)`,
  },
  '& > span': {
    fontSize: 13,
    background: PAGE,
    color: theme.maker.text.secondary,
    flex: '0 0 14px',
    textAlign: 'center',
    lineHeight: '16px',
    zIndex: 1,
    marginLeft: 82,
    transform: 'translateX(7px)',
  },
  [NARROW]: { paddingInline: 20, '&::after': { insetInline: 20 } },
}));

export const Workspace = styled('div')({
  display: 'grid',
  gridTemplateColumns: 'minmax(0,1fr)',
  padding: '6px 14px 0',
  [WIDE]: { gridTemplateColumns: 'minmax(0,1fr) 816px minmax(0,1fr)' },
  [NARROW]: { paddingInline: 10 },
});

export const Heading = styled('h1')(({ theme }) => ({
  margin: '0 0 20px',
  fontSize: 34,
  lineHeight: 1.22,
  fontWeight: 550,
  letterSpacing: '-0.03em',
  color: theme.maker.scale.teal['700'],
  '& > button': {
    display: 'block',
    padding: 0,
    border: 0,
    background: 'none',
    cursor: 'text',
    font: 'inherit',
    letterSpacing: 'inherit',
    color: 'inherit',
    textAlign: 'start',
    overflowWrap: 'anywhere',
    maxWidth: '100%',
    '&:focus-visible': { outline: `2px solid ${theme.maker.border.focused}` },
  },
  [NARROW]: { fontSize: 27, marginBottom: 15 },
}));

export const Paper = styled('div')({
  width: '100%',
  maxWidth: 816,
  marginInline: 'auto',
  minWidth: 0,
  '& > div': {
    width: '100%',
    background: PAGE,
    borderColor: EDGE,
    padding: '80px 96px',
    borderRadius: 5,
    minHeight: '100dvh',
  },
  [WIDE]: { gridColumn: 2, gridRow: 1 },
  [NARROW]: { '& > div': { padding: '28px 20px 60px' } },
});
