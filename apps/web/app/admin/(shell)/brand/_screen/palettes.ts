import type { BrandLook } from '@open-lms/contracts';
import { lookOf } from '../../../_brand/pick-color';
import { STANDARD_LOOK, sameLook } from '../../../../_brand/palette';

export const PALETTES = [
  { name: 'Teal and gold', look: STANDARD_LOOK },
  { name: 'Navy and orange', look: { mainColor: '#1F3A68', accentColor: '#E07A3F' } },
  { name: 'Plum and coral', look: { mainColor: '#6B2D5C', accentColor: '#E88D7D' } },
  { name: 'Green and mustard', look: { mainColor: '#1F5A3C', accentColor: '#C9A227' } },
  { name: 'Slate and blue', look: { mainColor: '#27323A', accentColor: '#3C8DBC' } },
  { name: 'Wine and copper', look: { mainColor: '#7A2331', accentColor: '#C98B5E' } },
];

export function palettesFor(site?: BrandLook | null) {
  if (!site) {
    return PALETTES.slice(0, 5);
  }
  const others = PALETTES.filter(({ look }) => !sameLook(look, site));
  return [{ name: 'From your website', look: site }, ...others.slice(0, 4)];
}

// Exact gold with another main is the legacy marker for automatic tinting.
export function withSecond(mainColor: string, second: string): BrandLook {
  const gold = mainColor !== STANDARD_LOOK.mainColor && second === STANDARD_LOOK.accentColor;
  return { mainColor, accentColor: gold ? '#D8A63D' : second };
}

// Undefined follows the draft (including late website answers). Null resets the second color.
export interface ColorEdits {
  mainColor?: string;
  accentColor?: string | null;
}

export function previewLook(draft: BrandLook, edits: ColorEdits, explicitGold = false): BrandLook {
  const main = edits.mainColor ?? draft.mainColor;
  if (edits.accentColor === null) {
    return lookOf(main);
  }
  if (edits.accentColor !== undefined) {
    return withSecond(main, edits.accentColor);
  }
  return explicitGold ? withSecond(main, STANDARD_LOOK.accentColor) : { ...draft, mainColor: main };
}
