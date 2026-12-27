'use client';

import { styled, type CSSObject, type Theme } from '@mui/material/styles';
import { SHORT_SCREEN, WINDOW_TOP } from '@open-lms/maker-ui';
import { companyGround, companyPhoto, paperGround } from '../../../_look/ground';
import { desk } from '../_outline/desk';

const ROW = 60;
export const BAR_BOTTOM = 'max(24px, env(safe-area-inset-bottom))';
const PHONE_BAR_BOTTOM = 'max(18px, env(safe-area-inset-bottom))';
const STEPS_TOP = 18;
const PHONE_TOP = 14;
const EXIT = 44;
const FADE = 'linear-gradient(transparent, #000 46%)';
// The bar hides a little more than the cards are wide, so that no edge of one shows beside it.
const GLOW = 8;
// Room a browser leaves around a focused control, so that no bar lies over it.
const CLEAR_OF_BAR = 112;
// At 400% zoom a bar that stays would leave no room to read.
export const TINY = '@media (max-width: 559.95px) and (max-height: 499.95px)';
/** A phone held upright, as one on its side has its buttons at the top. */
const PHONE = '@media (max-width: 559.95px)';
export const SMALLEST = '@media (max-width: 360px)';

/** The padding the shell's page has on one side, which a bar takes back to reach the edge. */
const side = (at: 'left' | 'right', padding: number): string =>
  `max(${padding}px, env(safe-area-inset-${at}))`;
export const bleed = (padding: number): CSSObject => ({
  marginLeft: `calc(-1 * ${side('left', padding)})`,
  marginRight: `calc(-1 * ${side('right', padding)})`,
});

/**
 * The buttons, always in sight at the bottom of the window. What is under them fades out, so a long
 * page is seen to go on.
 */
export const fadingBar = (theme: Theme): CSSObject => ({
  position: 'sticky',
  bottom: 0,
  zIndex: 1,
  padding: `36px 0 ${BAR_BOTTOM}`,
  // The page's own picture again, in the same place, so the bar has no color of its own.
  '&::before': {
    content: '""',
    position: 'absolute',
    inset: `0 -${GLOW}px`,
    zIndex: -1,
    background: `${paperGround(theme.maker.surface.page, 'var(--maker-ground-image)')} fixed`,
    maskImage: FADE,
    WebkitMaskImage: FADE,
  },
  '[data-company-look] &::before': companyGround,
  '[data-company-photo] &::before': companyPhoto,
  pointerEvents: 'none',
  '& > *': { pointerEvents: 'auto' },
  // The arrow stands in for "Back" on a phone; beside the word it says nothing more.
  [theme.breakpoints.up('sm')]: { '& > :first-child svg': { display: 'none' } },
  [theme.breakpoints.down('sm')]: { padding: `28px 0 ${PHONE_BAR_BOTTOM}` },
  [TINY]: { position: 'static', '&::before': { content: 'none' } },
});

/** A page of its own, as tall as the window so that its bar is always at the bottom. */
export const fullPage = (theme: Theme): CSSObject => {
  const { page } = theme.maker.additive.shell;
  return {
    gridTemplateRows: 'auto 1fr auto',
    minHeight: `calc(100dvh - ${STEPS_TOP}px)`,
    marginTop: STEPS_TOP - page.top,
    marginBottom: -page.bottom,
    [theme.breakpoints.down('md')]: {
      minHeight: `calc(100dvh - ${PHONE_TOP}px)`,
      marginTop: PHONE_TOP - page.phone.top,
      marginBottom: -page.phone.bottom,
    },
  };
};

const PREVIEW = '[data-step="preview"]';

/**
 * Steps, body and buttons. The buttons end the page where there is room, stay at the bottom of a
 * phone and of the last step on a desk, and share one row at the top with the steps on a phone held
 * sideways.
 */
export const Frame = styled('div')(({ theme }) => {
  const { page } = theme.maker.additive.shell;
  const { space } = theme.maker;
  return {
    ...fullPage(theme),
    display: 'grid',
    gap: space.xl,
    width: '100%',
    marginInline: 'auto',
    minWidth: 0,
    '&[data-step="details"]': { maxWidth: 900 },
    '&[data-step="content"]': { maxWidth: 900 },
    [`&${PREVIEW}`]: { maxWidth: 900 },
    [theme.breakpoints.down('sm')]: {
      gap: space.lg,
    },
    [SHORT_SCREEN]: {
      minHeight: 0,
      gridTemplateRows: 'auto',
      gridTemplateColumns: 'auto minmax(0, 1fr) auto',
      gridTemplateAreas: '"back steps next" "body body body"',
      columnGap: 0,
      rowGap: space.sm,
      maxWidth: 'none !important',
      width: 'auto',
      marginTop: -page.short.top,
      ...bleed(page.short.side),
    },
  };
});

const shortCell = (area: string, background: string): CSSObject => ({
  gridArea: area,
  position: 'sticky',
  top: WINDOW_TOP,
  zIndex: 1,
  display: 'grid',
  alignItems: 'center',
  minHeight: ROW,
  paddingInline: 16,
  background,
});

export const StepsCell = styled('div')(({ theme }) => ({
  minWidth: 0,
  [SHORT_SCREEN]: {
    ...shortCell('steps', theme.maker.surface.card),
    justifyContent: 'center',
    '& > *': { width: 'min(300px, 100%)' },
  },
}));

export const Body = styled('div')(({ theme }) => {
  const { short } = theme.maker.additive.shell.page;
  return {
    display: 'grid',
    // A short step stands in the middle of the page; a long one starts at the top.
    alignContent: 'safe center',
    gap: 20,
    minWidth: 0,
    '& :is(a, button, input, textarea)': { scrollMarginBlock: CLEAR_OF_BAR },
    // A place for a message still takes a gap while it is empty.
    [desk(theme)]: { [`${PREVIEW} > & > :empty`]: { position: 'absolute' } },
    '[data-first] > &': { alignContent: 'start' },
    [theme.breakpoints.down('md')]: { alignContent: 'start' },
    [SHORT_SCREEN]: {
      alignContent: 'start',
      gridArea: 'body',
      paddingLeft: side('left', short.side),
      paddingRight: side('right', short.side),
    },
  };
});

export const Buttons = styled('div')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: theme.maker.space.sm,
  minWidth: 0,
  ...fadingBar(theme),
  [SHORT_SCREEN]: { display: 'contents', '&::before': { content: 'none' } },
}));

/** The way out, in the corner of a page that has no menu. */
export const Exit = styled('button')(({ theme }) => ({
  position: 'fixed',
  zIndex: 2,
  top: `calc(${WINDOW_TOP} + 16px)`,
  right: 'max(24px, env(safe-area-inset-right))',
  display: 'grid',
  placeItems: 'center',
  width: EXIT,
  height: EXIT,
  padding: 0,
  border: `1px solid ${theme.maker.border.default}`,
  borderRadius: 12,
  background: theme.maker.surface.card,
  color: theme.maker.scale.teal['700'],
  cursor: 'pointer',
  '&:hover': { background: theme.maker.surface.overlay },
  '&:focus-visible': { outline: `2px solid ${theme.maker.border.focused}`, outlineOffset: 2 },
  [theme.breakpoints.down('md')]: { top: `calc(${WINDOW_TOP} + 12px)`, right: 16 },
  // There the page is a container, so "fixed" counts from the page, and that is under the bar.
  '[data-layout="phone"] &': { '--maker-window-top': '0px' },
  // Over a phone's one column it would lie on the fields, so it stays with the steps at the top.
  [theme.breakpoints.down('sm')]: { position: 'absolute' },
  // Back and Cancel share the only row there is.
  [SHORT_SCREEN]: { display: 'none' },
}));

export const BackCell = styled('div')(({ theme }) => ({
  // Alone in its bar it is as wide as what is above it, and needs no arrow.
  [PHONE]: {
    '&:has(+ :empty)': { flex: 1, '& > button': { width: '100%' }, '& svg': { display: 'none' } },
  },
  // On the narrowest phone its arrow leaves the room to the two buttons beside it.
  '@media (max-width: 339.95px)': { '& > button': { paddingInline: 14 } },
  [SHORT_SCREEN]: {
    ...shortCell('back', theme.maker.surface.card),
    paddingLeft: side('left', 16),
  },
}));

export const NextCell = styled('div')(({ theme }) => ({
  display: 'flex',
  gap: theme.maker.space.sm,
  [theme.breakpoints.down('sm')]: { flex: 1, '& > button': { flex: 1, paddingInline: 10 } },
  [PHONE]: { '&:empty': { display: 'none' } },
  [SHORT_SCREEN]: {
    ...shortCell('next', theme.maker.surface.card),
    display: 'flex',
    paddingRight: side('right', 16),
  },
}));

/** A word that gives its place to a shorter one where two buttons share a phone's width. */
export const Full = styled('span')({
  '@media (max-width: 389.95px)': { display: 'none' },
  [SHORT_SCREEN]: { display: 'none' },
});
export const Short = styled('span')({
  display: 'none',
  '@media (max-width: 389.95px)': { display: 'inline' },
  [SHORT_SCREEN]: { display: 'inline' },
});

/** "Back" beside two other buttons: on a phone only its arrow has room, and it keeps its name. */
export const BackWord = styled('span')(({ theme }) => ({
  [theme.breakpoints.down('sm')]: {
    position: 'absolute',
    width: 1,
    height: 1,
    overflow: 'hidden',
    clipPath: 'inset(50%)',
    whiteSpace: 'nowrap',
  },
}));
