import { styled } from '@mui/material/styles';
import { focusRing, quick, resetButton } from '../../internal';
import { overlayMotion } from '../../overlays/shared/overlay.styles';
import { navRowStyles } from './NavLink.styles';
import { GroupList } from './SideNav.styles';

const RAIL = '[data-layout="rail"] &';

// A section's row or rail item: a link's look on a button; marked while one of its pages is open.
// The reset goes first so the row's padding, type and colour win.
export const SectionButton = styled('button')(resetButton, navRowStyles, ({ theme }) => ({
  width: '100%',
  textAlign: 'start',
  '& [data-chevron]': { transition: quick(theme, ['transform']) },
  '&[aria-expanded="true"] [data-chevron]': { transform: 'rotate(180deg)' },
  [RAIL]: { textAlign: 'center', '& [data-chevron]': { display: 'none' } },
}));

// The disclosure chevron in the full sidebar; turns while open, hidden in the rail.
export const Chevron = styled('span')({ display: 'flex', flex: 'none' });

// The section's pages under its row (full sidebar and phone drawer).
export const SectionList = styled(GroupList)(({ theme }) => ({
  paddingInlineStart: theme.maker.space.md,
}));

// The head with the space over it, which a long list scrolls under.
const HEAD_HEIGHT = 80;

// v14 `.flyout-panel`: paper beside the rail, same height, square inner corners, overlay shadow.
export const FlyoutPanel = styled('section')(({ theme }) => {
  const { surface, text, corner, shadows, space, additive } = theme.maker;
  return {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: '100%',
    display: 'flex',
    flexDirection: 'column',
    gap: space.sm,
    width: additive.shell.flyoutWidth,
    padding: `${space.lg}px ${space.md}px ${space.md}px`,
    boxSizing: 'border-box',
    overflowY: 'auto',
    borderRadius: `0 ${corner.container}px ${corner.container}px 0`,
    background: surface.card,
    boxShadow: shadows.overlay,
    color: text.primary,
    // A card cut at the edge says there is more, as in the rail; a focused one stops under the head.
    scrollbarWidth: 'none',
    scrollPaddingBlock: `${HEAD_HEIGHT}px ${space.md}px`,
    '&[data-cards]': { width: additive.shell.flyoutCards.width },
    ...overlayMotion(theme, { opacity: 0, transform: `translateX(-${space.xs}px)` }),
  };
});

// Stays put while a long list scrolls under it.
export const FlyoutHead = styled('div')(({ theme }) => {
  const { space, surface, border } = theme.maker;
  return {
    position: 'sticky',
    top: -space.lg,
    zIndex: 1,
    display: 'flex',
    flex: 'none',
    alignItems: 'center',
    justifyContent: 'space-between',
    margin: `${-space.lg}px 0 0`,
    padding: `${space.lg}px ${space.xs}px ${space.xs}px`,
    borderBottom: `1px solid ${border.default}`,
    background: surface.card,
    '& h2': { ...theme.typography.sectionHeader, margin: 0 },
  };
});

// v14 `.dest`: tile, bold name, one-line description; hover and current fills.
export const FlyoutLink = styled('a')(({ theme }) => {
  const { surface, text, border, corner, space } = theme.maker;
  return {
    display: 'flex',
    alignItems: 'center',
    gap: space.sm,
    padding: `10px ${space.xs}px`,
    borderRadius: corner.controlLg,
    color: text.primary,
    textDecoration: 'none',
    transition: quick(theme, ['background-color']),
    '&:hover': { background: surface.tertiaryHover },
    '&[aria-current="page"]': {
      background: surface.selectedSubtle,
      boxShadow: `inset 0 0 0 1px ${border.selected}`,
    },
    '&:focus-visible': { ...focusRing(theme), outlineOffset: -2 },
    '& b': { ...theme.typography.label, display: 'block', fontWeight: 500 },
    '& small': { ...theme.typography.caption, display: 'block', color: text.secondary },
  };
});

export const FlyoutTile = styled('span')(({ theme }) => {
  const { surface, border, scale, corner, iconSize } = theme.maker;
  return {
    display: 'grid',
    placeItems: 'center',
    flex: 'none',
    width: 36,
    height: 36,
    boxSizing: 'border-box',
    borderRadius: corner.controlMd,
    background: surface.actionSecondary,
    border: `1px solid ${border.default}`,
    color: scale.teal['700'],
    '& svg': { width: iconSize.sm, height: iconSize.sm },
  };
});
