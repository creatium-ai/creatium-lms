import type { BrandLook, WebsitePictures } from '@open-lms/contracts';
import type { BrandDraft } from './use-brand';
export interface Found extends WebsitePictures {
  colors: string[];
  errors: string[];
  addedLogo: boolean;
  addedIcon: boolean;
  setup?: boolean;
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

export function summary(found: Found, brand: BrandDraft): string {
  const { logo, icon } = brand.unsaved.pictures;
  const parts = [
    found.addedLogo && logo && 'logo',
    found.addedIcon && icon && 'tab icon',
    addedColors(found.added, found.setup ? brand.look : brand.unsaved.look),
  ].filter((part): part is string => typeof part === 'string');
  if (!parts.length) {
    return choices(found);
  }
  const what = new Intl.ListFormat('en-US').format(parts);
  return what.charAt(0).toUpperCase() + what.slice(1) + ' added';
}

function choices(found: Found) {
  if (found.setup && (found.look || found.logos.length || found.icon)) {
    return 'Your choices are kept';
  }
  if (found.colors.length) {
    return 'Choose a color';
  }
  if (found.photos.length) {
    return 'Photos found';
  }
  return found.errors.length || found.logos.length || found.icon ? '' : 'Nothing found.';
}
