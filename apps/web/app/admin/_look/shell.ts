import { SHORT_SCREEN, type MakerSkin } from '@open-lms/maker-ui';
import { GROUND_SIZE } from './ground';

/** The room a page keeps free at its end on a phone, for the bar along the bottom. */
const TABS_ROOM = 112;
// A wide desk gets a wider page, up to where lines would be long to read.
const PAGE_WIDTH = 'clamp(1008px, 66vw, 1280px)';
const ON_PHONE = '[data-layout="phone"] > &';
const BESIDE_BARS = '[data-layout="phone"]:not([data-chrome="none"]) > &';
const CONTROLS = '& :is(a, button, input, select, textarea, [tabindex])';
const CURRENT = '[aria-current="page"] > &, [data-active="true"] > &';

/** The menu, the bars and the page's frame. */
export const shellSkin: MakerSkin = {
  // One picture, still behind every page, with no light or tint over it.
  shell: () => ({
    '&[data-ground="pattern"]::before': {
      position: 'fixed',
      backgroundSize: GROUND_SIZE,
      backgroundPosition: 'center top',
    },
    // This picture needs no second copy to hide where it repeats.
    '&[data-ground="pattern"]::after': { content: 'none' },
  }),
  shellMain: ({ maker }) => ({
    // The room a browser leaves around a focused control, so that neither bar lies over it.
    [BESIDE_BARS]: {
      [CONTROLS]: {
        scrollMarginTop: maker.additive.shell.phoneBarHeight + maker.space.sm,
        scrollMarginBottom: TABS_ROOM,
      },
    },
    paddingInline: `max(${maker.additive.shell.gutter}, (100% - ${PAGE_WIDTH}) / 2)`,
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
  }),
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
      background: `linear-gradient(${maker.surface.page} 72%, color-mix(in srgb, ${maker.surface.page} 0%, transparent))`,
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
    background: `linear-gradient(120deg, ${maker.additive.shell.rail.barTop}, ${maker.additive.shell.rail.barBottom})`,
    '& [aria-current="page"], & [data-here]': { fontWeight: 600 },
    '& [aria-current="page"] > :first-of-type, & [data-here] > :first-of-type': {
      background: maker.rail.tileSelected,
      color: maker.rail.bg,
    },
  }),
};
