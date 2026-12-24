import 'server-only';
import { PRODUCT_NAME } from '../../admin/_ui/brand';
import { usesSample } from './uses-sample';

/** How light a theme's pages are, for the logo that reads on them. */
export type Ground = 'light' | 'dark';

export interface Brand {
  /** Beside the menu. */
  logo: string;
  /** The logo itself, shown in place of the name. Null: the name is written out. */
  picture: string | null;
  /** The name is the product's own: the book stands beside it. */
  isDefault?: boolean;
  /** In the footer, after the year. */
  owner: string;
}

// A path of this site or an https address: anything else could not be a picture to load.
const PICTURE_ADDRESS = /^(\/(?!\/)|https:\/\/)\S+$/;

export const isPictureAddress = (address: string): boolean => PICTURE_ADDRESS.test(address);

function logoPicture(setting: 'LMS_LOGO' | 'LMS_LOGO_ON_LIGHT'): string | null {
  const address = process.env[setting]?.trim() ?? '';
  return isPictureAddress(address) ? address : null;
}

/** The logo for the light pages: the admin's sign-in, sign-up and setup, and light learner themes. */
export const logoOnLight = (): string | null => logoPicture('LMS_LOGO_ON_LIGHT');

/**
 * The name and logo of this install, from `LMS_NAME` and `LMS_LOGO`. On a light page the logo
 * made for light pages comes first.
 */
export function brandOf(ground: Ground = 'dark'): Brand {
  const picture = (ground === 'light' ? logoOnLight() : null) ?? logoPicture('LMS_LOGO');
  const name = process.env.LMS_NAME?.trim();
  if (name) {
    return { logo: name, picture, owner: name };
  }
  return {
    logo: PRODUCT_NAME,
    picture,
    isDefault: true,
    owner: usesSample() ? 'Your company' : '',
  };
}

/** The browser-tab title of a learner page. */
export const tabTitle = (page: string): string =>
  `${page} · ${process.env.LMS_NAME?.trim() || PRODUCT_NAME}`;
