import {
  BrandColor,
  type WebsiteBrand,
  type WebsiteLogo,
  type WebsitePhoto,
} from '@open-lms/contracts';
import { toHsl } from '../../../../_brand/color';
import { STANDARD_LOOK } from '../../../../_brand/palette';
import { withSecond } from './palettes';

/** Dots are choices only. A site can have dots without a main color. */
export function websiteColors(brand: WebsiteBrand | null): string[] {
  if (!brand) {
    return [];
  }
  const { main, second, accent } = brand.colors;
  const colors = [main, second, accent, ...brand.strongest];
  return [...new Set(colors.filter((color) => color !== null))].slice(0, 5);
}

/** Match the reader's separation of hues and shades. Very pale, dark and
 * low-chroma colors are usually backgrounds or text. */
export function usableSecond(main: string, candidate: string | null): candidate is string {
  if (!candidate || !BrandColor.safeParse(candidate).success) {
    return false;
  }
  const { h, s, l } = toHsl(candidate);
  const chroma = 2 * Math.min(l, 1 - l) * s;
  const first = toHsl(main);
  const gap = Math.abs(h - first.h);
  return (
    l >= 0.12 &&
    l <= 0.85 &&
    chroma >= 0.16 &&
    (Math.min(gap, 360 - gap) >= 25 || Math.abs(l - first.l) >= 0.3)
  );
}

export function websiteChoice(brand: WebsiteBrand | null) {
  const main = brand?.colors.main;
  const second =
    main && [brand.colors.second, brand.colors.accent].find((color) => usableSecond(main, color));
  if (!main) {
    return { look: null, second: false, colors: websiteColors(brand) };
  }
  const look = second ? withSecond(main, second) : { ...STANDARD_LOOK, mainColor: main };
  return { look, second: !!second, colors: websiteColors(brand) };
}

/** Use the same resize and rasterization path as a local upload. */
export function websiteFile({ contentType, data }: WebsitePhoto | WebsiteLogo): File {
  const bytes = Uint8Array.from(atob(data), (value) => value.charCodeAt(0));
  return new File([bytes], 'website-picture', { type: contentType });
}
