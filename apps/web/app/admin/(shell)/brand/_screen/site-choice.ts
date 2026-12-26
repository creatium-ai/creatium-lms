import type { WebsiteBrand, WebsiteLogo, WebsitePhoto } from '@open-lms/contracts';

/** Keep the site's main color first, followed by alternatives in the order found. */
export function websiteColors(brand: WebsiteBrand | null): string[] {
  if (!brand) {
    return [];
  }
  const { main, second, accent } = brand.colors;
  const colors = [main, second, accent, ...brand.strongest];
  return [...new Set(colors.filter((color) => color !== null))].slice(0, 6);
}

/** Use the same resize and rasterization path as a local upload. */
export function websiteFile({ contentType, data }: WebsitePhoto | WebsiteLogo): File {
  const bytes = Uint8Array.from(atob(data), (value) => value.charCodeAt(0));
  return new File([bytes], 'website-picture', { type: contentType });
}
