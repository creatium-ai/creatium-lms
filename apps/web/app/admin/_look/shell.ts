import type { CSSObject, Theme } from '@mui/material/styles';
import { SHORT_SCREEN, type MakerSkin } from '@open-lms/maker-ui';
import { COMPANY_VEIL } from '../../_brand/palette';
import { firstMain, firstShell } from './first-paint';
import { GROUND_SIZE } from './ground';

/** The bar along the bottom of a phone, with what is under it: Maker's own numbers for it. */
const TABS_HEIGHT = 62;
const TABS_BOTTOM = 'max(14px, env(safe-area-inset-bottom, 0px))';
/** From here on up nothing of the page is faded. It starts a little above the bar. */
const FADE = `calc(${TABS_HEIGHT + 40}px + ${TABS_BOTTOM})`;
/** Just under the top of the bar nothing of the page is left. */
const FADED = `calc(${TABS_HEIGHT - 8}px + ${TABS_BOTTOM})`;
/** The room a page keeps free at its end on a phone, so its last line stands clear of both. */
const TABS_ROOM = `calc(${TABS_HEIGHT + 50}px + ${TABS_BOTTOM})`;
/** How much of the bar at the top fades: what is under the logo, so nothing shows beside its foot. */
const BAR_FADE = 8;
// A wide desk gets a wider page, up to where lines would be long to read.
const PAGE_WIDTH = 'clamp(1008px, 66vw, 1280px)';
const ON_PHONE = '[data-layout="phone"] > &';
const BESIDE_BARS = '[data-layout="phone"]:not([data-chrome="none"]) > &';
/** What says how a change ended. The last is for a box that is scrolled to in its place. */
const MESSAGES = '[role="alert"], [role="status"], [data-brought-into-view]';
const BROUGHT_INTO_VIEW = `& :is(a, button, input, select, textarea, [tabindex], ${MESSAGES})`;
const MESSAGE = `& :is(${MESSAGES})`;
const CURRENT = '[aria-current="page"] > &, [data-active="true"] > &';

/** The frame a page stands in: beside the rail, or between the two bars of a phone. */
const shellMain = (theme: Theme): CSSObject => {
  const { maker } = theme;
  const sides = `max(${maker.additive.shell.gutter}, (100% - ${PAGE_WIDTH}) / 2)`;
  return {
    // A message brought into view does not end at the very edge of the screen: it would look cut off.
    [MESSAGE]: { scrollMarginBlock: maker.space.xl },
    // The room a browser leaves around what it brings into view, a focused control or a message, so
    // that neither bar lies over it. The bar at the top has its own room: see `clearOfTopBar`.
    [BESIDE_BARS]: {
      [BROUGHT_INTO_VIEW]: {
        scrollMarginTop: maker.space.sm,
        scrollMarginBottom: TABS_ROOM,
        [SHORT_SCREEN]: {
          scrollMarginTop: maker.additive.shell.phoneBarHeight + maker.space.sm,
        },
      },
    },
    paddingInline: sides,
    [ON_PHONE]: {
      '--maker-page-gap': '26px',
      paddingBottom: TABS_ROOM,
      // A phone held sideways keeps the menu button at the top instead.
      [SHORT_SCREEN]: { paddingBottom: maker.additive.shell.page.short.bottom },
    },
    '[data-chrome="none"] > &': {
      gridColumn: '1 / -1',
      gridRow: '1 / -1',
    },
    '[data-layout="phone"][data-chrome="none"] > &': {
      paddingBottom: maker.additive.shell.page.phone.bottom,
    },
    ...firstMain(theme, sides, TABS_ROOM),
  };
};

/**
 * The window counts what is behind the bar at the top as out of sight. A page change needs that: the
 * router leaves the window where it is while the top of the new page is in sight, and the focus on
 * the page then brings that top to the edge of the window. Without this its title is behind the bar.
 */
const clearOfTopBar = ({ maker }: Theme): CSSObject => ({
  'html:has(&[data-layout="phone"]:not([data-chrome="none"]))': {
    scrollPaddingTop: `calc(${maker.additive.shell.phoneBarHeight}px + env(safe-area-inset-top, 0px))`,
    // On its side the bar scrolls away with the page.
    [SHORT_SCREEN]: { scrollPaddingTop: 0 },
  },
});

/** The menu, the bars and the page's frame. */
export const shellSkin: MakerSkin = {
  // Keep the standard sketch untouched unless the company chose its own colors.
  shell: (theme) => ({
    ...clearOfTopBar(theme),
    '&[data-ground="pattern"]::before': {
      position: 'fixed',
      backgroundSize: GROUND_SIZE,
      backgroundPosition: 'center top',
    },
    // This picture needs no second copy to hide where it repeats.
    '&[data-ground="pattern"]::after': { content: 'none' },
    // On a phone the page fades out behind the bar, so it is seen to go on. It is the same picture
    // in the same place once more, over the page and under the bar, and only its foot shows.
    '&[data-ground="pattern"]:has(> [data-phone-tabs])::after': {
      content: '""',
      position: 'fixed',
      zIndex: theme.zIndex.appBar - 1,
      backgroundColor: theme.maker.surface.page,
      backgroundSize: GROUND_SIZE,
      backgroundPosition: 'center top',
      transform: 'none',
      maskImage: `linear-gradient(to top, #000 ${FADED}, transparent ${FADE})`,
      WebkitMaskImage: `linear-gradient(to top, #000 ${FADED}, transparent ${FADE})`,
    },
    // Paint both layers alike so the picture stays in place under the fading phone bar.
    '&[data-company-look]::before, &[data-company-look]::after': {
      backgroundImage: `linear-gradient(${COMPANY_VEIL}, ${COMPANY_VEIL}), var(--maker-ground-image)`,
      filter: 'grayscale(1) brightness(1.03)',
    },
    '&[data-company-photo]::before, &[data-company-photo]:has(> [data-phone-tabs])::after': {
      backgroundSize: 'cover',
      backgroundPosition: 'center',
      backgroundRepeat: 'no-repeat',
    },
    ...firstShell(theme),
  }),
  shellMain,
  rail: ({ maker }) => ({
    borderRadius: 28,
    background: `linear-gradient(180deg, ${maker.additive.shell.rail.barTop}, ${maker.rail.bg} 45%, ${maker.additive.shell.rail.barBottom})`,
  }),
  // Where someone is shows once: a gold tile and a stronger word, and nothing behind them.
  navLink: () => ({
    '&[aria-current="page"], &[aria-current="page"]:hover': {
      background: 'transparent',
      fontWeight: 600,
    },
  }),
  navTile: ({ maker }) => ({
    borderRadius: 12,
    width: 34,
    height: 34,
    [CURRENT]: { background: maker.rail.tileSelected, boxShadow: 'none', color: maker.rail.bg },
  }),
  drawer: () => ({ borderRadius: '0 28px 28px 0' }),
  topbar: ({ maker }) => ({
    '&[data-layout="phone"]': {
      background: `linear-gradient(${maker.surface.page} calc(100% - ${BAR_FADE}px), color-mix(in srgb, ${maker.surface.page} 0%, transparent))`,
      color: maker.scale.teal['700'],
      paddingInline: 20,
      // The menu button of a phone on its side. It is drawn for a teal bar, and this one is light.
      '& > button': {
        color: 'inherit',
        '&:hover, &:active': {
          background: `color-mix(in srgb, ${maker.scale.teal['700']} 8%, transparent)`,
        },
        '&:focus-visible': { outlineColor: maker.border.focused },
      },
    },
  }),
  // The page's own title is right under the bar.
  topbarTitle: () => ({ '[data-layout="phone"] &': { visibility: 'hidden' } }),
  phoneTabs: ({ maker }) => ({
    // As large as five words beside each other fit on the phone.
    '&& > *': { fontSize: 'clamp(11px, 3.5vw, 13px)' },
    background: `linear-gradient(120deg, ${maker.additive.shell.rail.barTop}, ${maker.additive.shell.rail.barBottom})`,
    '& [aria-current="page"], & [data-here]': { fontWeight: 600 },
    '& [aria-current="page"] > :first-of-type, & [data-here] > :first-of-type': {
      background: maker.rail.tileSelected,
      color: maker.rail.bg,
    },
  }),
};
