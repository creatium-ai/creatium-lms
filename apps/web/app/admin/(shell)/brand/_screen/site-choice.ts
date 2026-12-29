import type { WebsiteBrand, WebsiteLogo, WebsitePhoto } from '@open-lms/contracts';

/** Dots are choices only. A site can have dots without a main color. */
export function websiteColors(brand: WebsiteBrand | null): string[] {
  if (!brand) {
    return [];
  }
  const { main, second, accent } = brand.colors;
  const colors = [main, second, accent, ...brand.strongest];
  return [...new Set(colors.filter((color) => color !== null))].slice(0, 5);
}

/** Only the main color goes into the draft. */
export function websiteChoice(brand: WebsiteBrand | null) {
  return { main: brand?.colors.main ?? null, colors: websiteColors(brand) };
}

/** Use the same resize and rasterization path as a local upload. */
export function websiteFile({ contentType, data }: WebsitePhoto | WebsiteLogo): File {
  const bytes = Uint8Array.from(atob(data), (value) => value.charCodeAt(0));
  return new File([bytes], 'website-picture', { type: contentType });
}
