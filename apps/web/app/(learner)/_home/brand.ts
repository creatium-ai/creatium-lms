import 'server-only';
import { companyAddresses } from '../../_api/company';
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

export const isPictureAddress = (address: string): boolean =>
  PICTURE_ADDRESS.test(address) &&
  !address.includes('\\') &&
  URL.canParse(address, 'https://lms.invalid');

function logoPicture(setting: 'LMS_ICON' | 'LMS_LOGO' | 'LMS_LOGO_ON_LIGHT'): string | null {
  const address = process.env[setting]?.trim() ?? '';
  return isPictureAddress(address) ? address : null;
}

export const installIcon = (): string | null => logoPicture('LMS_ICON');

/** The logo for the light pages: the admin's sign-in, sign-up and setup, and light learner themes. */
export const logoOnLight = (): string | null => logoPicture('LMS_LOGO_ON_LIGHT');

/**
 * `LMS_NAME`, else the name of the company that is open. A site for many companies is not named
 * after its own: there the company comes first.
 */
function ownName(company: string | null): string | null {
  const install = process.env.LMS_NAME?.trim() || null;
  return companyAddresses() ? (company ?? install) : (install ?? company);
}

/**
 * What stands beside the menu for people of `company`, which is null when it is not known or has no
 * name yet. The logo is that of the install, `LMS_LOGO`. On a light page the one made for light
 * pages comes first. On a site for many companies it is not the company's, so its name is written.
 */
export function brandOf(ground: Ground = 'dark', company: string | null = null): Brand {
  const install = (ground === 'light' ? logoOnLight() : null) ?? logoPicture('LMS_LOGO');
  const picture = company !== null && companyAddresses() ? null : install;
  const name = ownName(company);
  if (name !== null) {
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
export const tabTitle = (page: string, company: string | null = null): string =>
  `${page} · ${ownName(company) ?? PRODUCT_NAME}`;
