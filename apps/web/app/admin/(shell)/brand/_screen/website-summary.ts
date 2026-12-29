import type { BrandLook, WebsitePictures } from '@open-lms/contracts';
import type { BrandDraft } from './use-brand';
export interface Found extends WebsitePictures {
  colors: string[];
  errors: string[];
  addedLogo: boolean;
  addedIcon: boolean;
  previousIcon: BrandDraft['unsaved']['pictures']['icon'];
  previousLogo: BrandDraft['unsaved']['pictures']['logo'];
  look: BrandLook | null;
  added: Partial<BrandLook>;
}

function addedColors(added: Partial<BrandLook>, colors: BrandLook | null) {
  if (!colors) {
    return false;
  }
  const main = added.mainColor === colors.mainColor;
  const second = added.accentColor === colors.accentColor;
  return main && second ? 'colors' : (main || second) && 'color';
}

/** Why nothing at all came of the address, so it is still the one to correct. */
export function whyUnread(found: Found | undefined): string | undefined {
  const parts = [found?.look, found?.icon, found?.colors[0], found?.logos[0], found?.photos[0]];
  return parts.some(Boolean) ? undefined : found?.errors.join(' ') || undefined;
}

export function summary(found: Found, brand: BrandDraft): string {
  const { logo, icon } = brand.unsaved.pictures;
  const parts = [
    found.addedLogo && logo && logo !== found.previousLogo && 'logo',
    found.addedIcon && icon && icon !== found.previousIcon && 'tab icon',
    addedColors(found.added, brand.unsaved.look),
  ].filter((part): part is string => typeof part === 'string');
  if (!parts.length) {
    return choices(found);
  }
  const what = new Intl.ListFormat('en-US').format(parts);
  return what.charAt(0).toUpperCase() + what.slice(1) + ' added';
}

function choices(found: Found) {
  if (found.colors.length) {
    return 'Choose a color';
  }
  if (found.photos.length) {
    return 'Photos found';
  }
  return found.errors.length || found.logos.length || found.icon ? '' : 'Nothing found.';
}
