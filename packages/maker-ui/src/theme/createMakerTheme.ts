import { createTheme } from '@mui/material/styles';
import type { Theme, ThemeOptions } from '@mui/material/styles';
import './augmentation';
import { makerCardComponents } from './cardComponents';
import {
  makerBreakpoints,
  makerShadows,
  makerShape,
  makerSpacing,
  makerTransitions,
} from './layout';
import { withBundledFont } from './fonts';
import { makerThemeTokens } from './makerField';
import { mergeOptions } from './mergeOptions';
import { makerPalette } from './palette';
import { makerAdditiveTokens, makerTokens, type MakerAdditiveTokens } from './tokens';
import { makerTypography } from './typography';
import { makerAdditiveTypography } from './additiveTypography';

/** The card's tokens with a theme's own over them, so an area's or a brand's colors reach its cards. */
function cardTokens(overrides: readonly object[]): MakerAdditiveTokens['card'] {
  const base = { maker: { additive: { card: makerAdditiveTokens.card } } };
  return mergeOptions(base, ...overrides).maker.additive.card;
}

/** Base MUI options built from the Maker tokens, with `overrides` deep-merged into them. */
export function makerThemeOptions(...overrides: readonly object[]): ThemeOptions {
  const t = { ...makerTokens, fontFamily: withBundledFont(makerTokens.fontFamily) };
  const options: ThemeOptions = {
    palette: makerPalette(t),
    typography: { ...makerTypography(t), ...makerAdditiveTypography(makerAdditiveTokens, t) },
    shape: makerShape(t),
    spacing: makerSpacing(t),
    shadows: makerShadows(t),
    breakpoints: makerBreakpoints(makerAdditiveTokens),
    transitions: makerTransitions(t),
    maker: makerThemeTokens(t, makerAdditiveTokens),
    components: makerCardComponents(t, cardTokens(overrides)),
  };
  return mergeOptions(options, ...overrides);
}

/**
 * Creates the Maker MUI theme. Overrides are deep-merged into the Maker options before MUI
 * builds the theme, so spacing and breakpoint overrides keep working helpers.
 */
export function createMakerTheme(...overrides: ThemeOptions[]): Theme {
  return createTheme(makerThemeOptions(...overrides));
}
