'use client';

import { styled, type CSSObject, type Theme } from '@mui/material/styles';
import { Notice, SHORT_SCREEN, WINDOW_TOP } from '@open-lms/maker-ui';

/** The bar's own height, in one row or in two. Its place is as high before it comes, so nothing jumps. */
const ONE_ROW = 72;
const TWO_ROWS = 100;
/** Where the words and the buttons no longer fit beside each other. */
const NARROW = '@container live (max-width: 480px)';
/** Where the name of the one change fits only in slightly smaller letters. */
const SMALL = '@container live (max-width: 339.95px)';
/** Where it would break to a second line even so. */
const TINY = '@container live (max-width: 299.95px)';
/** As high as the mark beside a title. */
const MARK = 26;
const ON_PHONE = '[data-layout="phone"] &';

const underWindowTop = (px: number): string => `calc(${WINDOW_TOP} + ${px}px)`;

/** How far from the top the bar stands while the page scrolls. */
const topsOf = (theme: Theme) => ({
  wide: theme.maker.space.sm,
  // Under a phone's own bar, which scrolls away when the phone is held sideways.
  phone: theme.maker.additive.shell.phoneBarHeight + theme.maker.space.xs,
  short: theme.maker.space.xs,
});

/**
 * What a browser keeps free at the top, so a focused control is never under the bar. The frame has a
 * rule of its own for a phone's bar (`clearOfTopBar`). The second attribute makes this one stronger.
 */
function scrollRoom(theme: Theme): CSSObject {
  const { wide, phone, short } = topsOf(theme);
  const room = (top: number) => ({
    scrollPaddingTop: underWindowTop(top + TWO_ROWS + theme.maker.space.sm),
  });
  return {
    'html:has(&[data-stays])': room(wide),
    'html:has([data-layout="phone"] &[data-live-state][data-stays])': {
      ...room(phone),
      [SHORT_SCREEN]: room(short),
    },
  };
}

/** Its place at the top of the page. While it says something it stays there as the page scrolls. */
export const Place = styled('div')(({ theme }) => ({
  ...scrollRoom(theme),
  containerType: 'inline-size',
  containerName: 'live',
  // As near to the cards as they are to each other: it is about them.
  marginBottom: `calc(${theme.maker.space.lg}px - var(--maker-page-gap, ${theme.maker.space.lg}px))`,
  '&[data-stays]': {
    position: 'sticky',
    top: underWindowTop(topsOf(theme).wide),
    zIndex: theme.zIndex.appBar - 2,
    [ON_PHONE]: {
      top: underWindowTop(topsOf(theme).phone),
      [SHORT_SCREEN]: { top: underWindowTop(topsOf(theme).short) },
    },
  },
}));

export const Inside = styled('div')(({ theme }) => ({
  ...theme.typography.bodySm,
  display: 'grid',
  alignContent: 'center',
  minHeight: ONE_ROW,
  color: theme.maker.text.secondary,
  [NARROW]: { minHeight: TWO_ROWS },
}));

export const Bar = styled(Notice)(({ theme }) => ({
  ...theme.typography.body,
  boxSizing: 'border-box',
  minHeight: ONE_ROW,
  color: theme.maker.text.primary,
  boxShadow: `inset 0 0 0 1px ${theme.maker.scale.gold['200']}`,
  [NARROW]: {
    minHeight: TWO_ROWS,
    rowGap: theme.maker.space.sm,
    '& > :last-child': { flex: '1 1 100%' },
  },
  // The line stays as high as it is, and so does the bar.
  [SMALL]: { fontSize: 15, lineHeight: '24px' },
}));

export const Words = styled('span')({
  '& > b': { fontWeight: 600 },
  // A phone has no room for all the names. Each part is marked too, and a screen reader still says them.
  [NARROW]: { '&[data-many] > span': { display: 'none' } },
  [TINY]: { '& > span': { display: 'none' } },
});

export const Actions = styled('span')(({ theme }) => ({
  display: 'flex',
  gap: theme.maker.space.xs,
  '& > button': { minHeight: 44, flex: '1 1 auto' },
}));

/** What came of publishing: in the bar, or at its height where it takes the bar's place. */
export const Said = styled('div')({ outline: 0 });

/** A title, and beside it whether the part is live. As high with the mark as without. */
export const Titled = styled('span')(({ theme }) => ({
  ...theme.typography.sectionTitle,
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: `${theme.maker.space.xxs}px ${theme.maker.space.sm}px`,
  minHeight: MARK,
  // A size smaller, so a title and its mark still share a line and nothing moves.
  '@media (max-width: 359.95px)': { fontSize: 20 },
}));
