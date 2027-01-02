import { id } from './audit-roles.js';

type FontDetails = { fontSlot: string; fontVersion: string };

function fontDetails({ fontSlot, fontVersion }: FontDetails) {
  if (!/^[1-8]$/.test(fontSlot)) {
    throw new Error('Invalid company font position');
  }
  return { fontSlot, fontVersion: id(fontVersion) };
}

/** Records of a changed brand say who and when. The colors and pictures are not kept in them. */
export interface BrandAudit {
  'brand.font_licensed': FontDetails;
  'brand.font_removed': FontDetails;
  'brand.look_changed': Record<string, never>;
  'brand.logo_changed': Record<string, never>;
  'brand.logo_removed': Record<string, never>;
  'brand.icon_changed': Record<string, never>;
  'brand.icon_removed': Record<string, never>;
  'brand.background_changed': Record<string, never>;
  'brand.background_removed': Record<string, never>;
  'brand.sign_in_picture_changed': Record<string, never>;
  'brand.sign_in_picture_removed': Record<string, never>;
  'brand.admin_home_picture_changed': Record<string, never>;
  'brand.admin_home_picture_removed': Record<string, never>;
  'brand.desktop_changed': Record<string, never>;
  'brand.theme_changed': Record<string, never>;
  'brand.layout_changed': Record<string, never>;
}

const none = (): Record<string, never> => ({});

export const BRAND_DETAILS = {
  'brand.font_licensed': fontDetails,
  'brand.font_removed': fontDetails,
  'brand.look_changed': none,
  'brand.logo_changed': none,
  'brand.logo_removed': none,
  'brand.icon_changed': none,
  'brand.icon_removed': none,
  'brand.background_changed': none,
  'brand.background_removed': none,
  'brand.sign_in_picture_changed': none,
  'brand.sign_in_picture_removed': none,
  'brand.admin_home_picture_changed': none,
  'brand.admin_home_picture_removed': none,
  'brand.desktop_changed': none,
  'brand.theme_changed': none,
  'brand.layout_changed': none,
};

export const BRAND_TARGETS = {
  'brand.font_licensed': 'organisation',
  'brand.font_removed': 'organisation',
  'brand.look_changed': 'organisation',
  'brand.logo_changed': 'organisation',
  'brand.logo_removed': 'organisation',
  'brand.icon_changed': 'organisation',
  'brand.icon_removed': 'organisation',
  'brand.background_changed': 'organisation',
  'brand.background_removed': 'organisation',
  'brand.sign_in_picture_changed': 'organisation',
  'brand.sign_in_picture_removed': 'organisation',
  'brand.admin_home_picture_changed': 'organisation',
  'brand.admin_home_picture_removed': 'organisation',
  'brand.desktop_changed': 'organisation',
  'brand.theme_changed': 'organisation',
  'brand.layout_changed': 'organisation',
} as const satisfies Record<keyof BrandAudit, string>;
