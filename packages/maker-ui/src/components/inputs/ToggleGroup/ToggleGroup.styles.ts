import { styled } from '@mui/material/styles';
import type { CSSObject, Theme } from '@mui/material/styles';
import { focusRing, quick, resetButton } from '../../internal';
import { skin } from '../../internal/skin';

const FINGER = 44;

/** Icons side by side on an inset track. Their rules outrank an app's own look for the pills. */
const iconTrack = ({ maker }: Theme): CSSObject => ({
  flexWrap: 'nowrap',
  gap: 0,
  padding: 0,
  border: 0,
  borderRadius: maker.corner.pill,
  background: maker.surface.inset,
});

// The button is as big as a finger; the see-through edge keeps the chosen pill a little smaller.
const iconOption = ({ maker }: Theme): CSSObject => ({
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  minWidth: FINGER,
  minHeight: FINGER,
  padding: 0,
  border: `${maker.space.xxs}px solid transparent`,
  borderRadius: maker.corner.pill,
  background: 'transparent',
  backgroundClip: 'padding-box',
  '&:hover': { background: 'transparent', color: maker.text.primary },
  '&[aria-pressed="true"], &[aria-pressed="true"]:hover': {
    background: maker.surface.card,
    backgroundClip: 'padding-box',
    boxShadow: `inset 0 0 0 1px ${maker.border.default}`,
    color: maker.text.link,
  },
});

// Maker `MuiToggleButtonGroup`: card fill, hairline edge, 4px pad. Its corner is the option's 20
// plus that pad, so one row reads as a pill and options that wrap still sit inside it.
export const ToggleTrack = styled('div')(({ theme }) => {
  const { surface, border, borderWidth, space } = theme.maker;
  return {
    display: 'inline-flex',
    flexWrap: 'wrap',
    gap: space.xxs,
    maxWidth: '100%',
    padding: space.xxs,
    border: `${borderWidth.default}px solid ${border.default}`,
    borderRadius: 24,
    background: surface.card,
    '&[data-icons]': iconTrack(theme),
  };
}, skin('toggle'));

// Maker `MuiToggleButton`: 16px sides, weight 500, 20 corner; the chosen one is the action fill.
export const ToggleOptionRoot = styled('button')(({ theme }) => {
  const { surface, text, space } = theme.maker;
  return {
    ...resetButton,
    ...theme.typography.bodySm,
    fontWeight: theme.typography.fontWeightMedium,
    // With the pad and edge: 48px, level with a large field beside it.
    minHeight: 38,
    padding: `6px ${space.md}px`,
    borderRadius: 20,
    color: text.secondary,
    whiteSpace: 'nowrap',
    transition: quick(theme, ['background-color', 'color']),
    '&:hover': { background: surface.tertiaryHover },
    '&[aria-pressed="true"]': { background: surface.action, color: text.onAction },
    '&[aria-pressed="true"]:hover': { background: surface.actionHover },
    '&:focus-visible': focusRing(theme),
    // Options sit side by side, so they grow for a finger instead of sharing a wider hit area.
    '@media (pointer: coarse)': { minHeight: FINGER, minWidth: FINGER },
    '[data-icons] > &': iconOption(theme),
  };
}, skin('toggleOption'));
