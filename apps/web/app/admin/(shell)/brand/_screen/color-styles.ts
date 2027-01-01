'use client';

import { styled, type Theme } from '@mui/material/styles';

export const Swatch = styled('i')(({ theme }) => ({
  width: theme.maker.controlHeight.sm,
  height: theme.maker.controlHeight.sm,
  borderRadius: '50%',
  boxShadow: 'inset 0 0 0 1px #0001',
  forcedColorAdjust: 'none',
}));
export const Code = styled('span')(({ theme }) => ({
  ...theme.typography.bodySm,
  color: theme.maker.text.secondary,
  marginRight: theme.maker.space.sm,
  fontVariantNumeric: 'tabular-nums',
}));
export const Colors = styled('div')({ padding: '24px 0 14px' });
/**
 * As high as the button that can stand in it, so nothing moves when that comes. A failure can have
 * a button at its end: the name of a color stands over the colors, and has room of its own there.
 */
export const Head = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  justifyContent: 'space-between',
  columnGap: theme.maker.space.sm,
  minHeight: theme.maker.controlHeight.input,
  marginBlock: -10,
  '&:has([role="alert"])': { marginBottom: 40 },
}));
const smallTargets = {
  '@container (max-width: 313px)': {
    gap: '10px 0',
    gridTemplateColumns: 'repeat(6,44px)',
    justifyContent: 'space-between',
  },
  '@container (max-width: 273px)': {
    gridTemplateColumns: 'repeat(3,44px)',
    justifyContent: 'space-around',
    rowGap: 16,
  },
};
const targets = (theme: Theme) => ({
  '& label, & button': {
    position: 'relative',
    width: 44,
    height: 44,
    display: 'grid',
    placeItems: 'center',
  },
  '& button': { padding: 0, background: 'none', border: 0, cursor: 'pointer' },
  '& button i': {
    display: 'grid',
    placeItems: 'center',
    border: '1.5px solid #CFC5B2',
    font: 'inherit',
    fontSize: 22,
    color: theme.maker.rail.bg,
  },
  '& input': {
    position: 'absolute',
    width: 44,
    height: 44,
    opacity: 0,
    cursor: 'pointer',
    margin: 0,
  },
  '& i': {
    width: '100%',
    height: '100%',
    borderRadius: '50%',
    forcedColorAdjust: 'none',
    '@container (min-width: 274px) and (max-width: 313px)': {
      width: 'min(44px, calc((100cqw - 50px) / 6))',
      height: 'auto',
      aspectRatio: '1',
    },
  },
});
const tips = (theme: Theme) => ({
  '& label > span, & button > span': {
    ...theme.typography.caption,
    position: 'absolute',
    bottom: 'calc(100% + 8px)',
    visibility: 'hidden',
    whiteSpace: 'nowrap',
    zIndex: 1,
    pointerEvents: 'none',
    padding: '4px 8px',
    borderRadius: theme.maker.corner.controlSm,
    background: theme.maker.rail.bg,
    color: theme.maker.scale.paper.white,
  },
  '& label:first-of-type > span': { left: 0 },
  '& button > span, & label:last-of-type > span': { right: 0 },
  '& label:hover > span, & label:focus-within > span, & button:hover > span, & button:focus-visible > span':
    { visibility: 'visible' },
});
export const Palettes = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'repeat(6,1fr)',
  gap: 10,
  margin: '14px 0 12px',
  ...smallTargets,
  '& [role="radiogroup"]': { display: 'contents' },
  ...targets(theme),
  ...tips(theme),
  '& :checked + i, & [aria-pressed="true"] i': {
    outline: '2px solid ' + theme.maker.rail.bg,
    outlineOffset: 3,
  },
  '& :focus-visible + i, & button:focus-visible i': {
    boxShadow: '0 0 0 2px ' + theme.maker.surface.card,
    outline: '3px dashed ' + theme.maker.border.focused,
    outlineOffset: 3,
  },
}));
