'use client';

import { styled, type Theme } from '@mui/material/styles';

const WIDE = '@media (width >= 1000px)';
const MENU_WIDTH = 240;
/** On a phone the menu is above the page, so it must not push that out of sight. */
const MENU_HEIGHT = 208;
const STEP = 16;
const DEPTHS = [1, 2, 3, 4];

/** Further in for each level of the menu. */
const indented = (theme: Theme) =>
  Object.fromEntries(
    DEPTHS.map((depth) => [
      `&[data-depth="${depth}"]`,
      { paddingInlineStart: theme.maker.space.md + depth * STEP },
    ]),
  );

export const Beside = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.md,
  minWidth: 0,
  [WIDE]: { gridTemplateColumns: `${MENU_WIDTH}px minmax(0, 1fr)`, alignItems: 'start' },
}));

export const Pages = styled('nav')(({ theme }) => ({
  boxSizing: 'border-box',
  minWidth: 0,
  maxHeight: MENU_HEIGHT,
  overflowY: 'auto',
  padding: theme.maker.space.xs,
  border: `1px solid ${theme.maker.border.default}`,
  borderRadius: 20,
  background: theme.maker.surface.card,
  [WIDE]: { maxHeight: 'calc(100svh - 200px)' },
}));

export const MenuList = styled('ul')({ margin: 0, padding: 0, listStyle: 'none' });

const line = (theme: Theme) => ({
  ...theme.typography.body,
  boxSizing: 'border-box' as const,
  display: 'flex',
  alignItems: 'center',
  width: '100%',
  minHeight: 44,
  paddingBlock: theme.maker.space.xs,
  paddingInline: theme.maker.space.md,
  overflowWrap: 'anywhere' as const,
  textAlign: 'start' as const,
  ...indented(theme),
});

export const Heading = styled('p')(({ theme }) => ({
  ...line(theme),
  margin: 0,
  color: theme.maker.text.secondary,
}));

const page = (theme: Theme) => ({
  ...line(theme),
  border: 0,
  borderRadius: 12,
  background: 'none',
  color: theme.maker.text.primary,
  cursor: 'pointer',
  '&:hover': { background: theme.maker.surface.inset },
  '&[aria-current]': { background: theme.maker.surface.inset, fontWeight: 600 },
  '&:focus-visible': { outline: `2px solid ${theme.maker.border.focused}`, outlineOffset: -2 },
});

export const Page = styled('button')(({ theme }) => page(theme));

/** A page for a tab of its own, which says so under its name. */
export const TabPage = styled('a')(({ theme }) => ({
  ...page(theme),
  flexDirection: 'column',
  alignItems: 'flex-start',
  justifyContent: 'center',
  textDecoration: 'none',
  '& small': { ...theme.typography.bodySm, color: theme.maker.text.secondary },
}));
