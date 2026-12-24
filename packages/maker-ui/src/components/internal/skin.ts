import type { CSSObject, Theme } from '@mui/material/styles';
import type { SkinPart } from '../../theme/skin';

interface Themed {
  theme: Theme;
}

/** The theme's own styles for a part, as the last style argument of the styled component. */
export const skin =
  (part: SkinPart) =>
  (props: Themed): CSSObject =>
    props.theme.maker.skin?.[part]?.(props.theme, { ...props }) ?? {};

/** The same for a part drawn with `sx`. */
export const skinSx = (theme: Theme, part: SkinPart): CSSObject =>
  theme.maker.skin?.[part]?.(theme, {}) ?? {};
