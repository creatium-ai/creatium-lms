'use client';

import { styled, type CSSObject } from '@mui/material/styles';
import { MIN_TOUCH_TARGET } from '../../../_ui/touch';

// Asked of the page's own width, because the shell takes more or less of the window.
export const PHONE = '@container org (max-width: 559.95px)';
export const TWO_CARDS = '@container org (max-width: 859.95px)';

/** Where the page is as narrow as a phone's. */
export const whenNarrow = (styles: CSSObject): CSSObject => ({ [PHONE]: styles });

export const Page = styled('div')({ containerType: 'inline-size', containerName: 'org' });

/**
 * The list of teams, or the page of the one chosen. The list stays in the page, only hidden, so it
 * is as it was on the way back.
 */
export const Panes = styled('div')({
  minWidth: 0,
  '&[data-showing="unit"] > [data-part="tree"]': { display: 'none' },
  '&[data-showing="tree"] > [data-part="unit"]': { display: 'none' },
});

export const Stack = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.sm,
  minWidth: 0,
}));

/** Holds what someone typed, which can be one long word. */
export const Typed = styled('div')({ minWidth: 0, overflowWrap: 'anywhere' });

/** The hint and the search box, over the cards. */
export const TreeTop = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: theme.maker.space.sm,
  minWidth: 0,
  '& > :last-child': { width: 300, maxWidth: '100%' },
  ...whenNarrow({ '& > span': { display: 'none' }, '& > :last-child': { width: '100%' } }),
}));

export const ResultList = styled('ul')({ listStyle: 'none', margin: 0, padding: 0, minWidth: 0 });

export const ResultButton = styled('button')(({ theme }) => ({
  ...theme.typography.body,
  display: 'grid',
  gap: theme.maker.space.xxs,
  width: '100%',
  minHeight: MIN_TOUCH_TARGET,
  padding: theme.maker.space.xs,
  border: 0,
  borderRadius: theme.maker.corner.controlSm,
  background: 'none',
  color: theme.maker.text.primary,
  textAlign: 'start',
  overflowWrap: 'anywhere',
  cursor: 'pointer',
  '&:hover': { background: theme.maker.surface.tertiaryHover },
  '&:focus-visible': {
    outline: `2px solid ${theme.maker.border.focused}`,
    outlineOffset: -2,
  },
}));

export const Quiet = styled('span')(({ theme }) => ({
  ...theme.typography.caption,
  color: theme.maker.text.secondary,
}));
