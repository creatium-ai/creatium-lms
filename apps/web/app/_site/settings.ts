import 'server-only';
import { isPictureAddress, installIcon } from '../(learner)/_home/brand';
import { ownHost, usesHttps } from '../_auth/settings';
import { DEFAULT_ICON } from '../_brand/default-icon';
import { PRODUCT_NAME } from '../admin/_ui/brand';

/** Off unless the install turns it on: then the bare address leads to sign-in. */
export const showsFrontPage = (): boolean => process.env.LMS_FRONT_PAGE === 'true';

/** This LMS's public address, from `LMS_WEB_URL`, so a copy never claims to be another one. */
export function siteOrigin(): string | null {
  const host = ownHost();
  return host === null ? null : `${usesHttps() ? 'https' : 'http'}://${host}`;
}

export interface SiteBrand {
  /** Ends in "LMS", as in "Example LMS". */
  name: string;
  /** Null: the product's own icon and the name stand in for it. */
  logoOnLight: string | null;
  logoOnDark: string | null;
  /** The small mark in the round picture and the browser tab. */
  mark: string | null;
  icon: string;
  /** The website of whoever runs this LMS, for the footer. */
  ownerUrl: URL | null;
  /** What a company pays to be run here, as in "$3 per learner per year". Null: no price is said. */
  hostedPrice: string | null;
  /** A line under the price, as in "Free while we launch". */
  hostedNote: string | null;
}

function picture(setting: string): string | null {
  const address = process.env[setting]?.trim() ?? '';
  return isPictureAddress(address) ? address : null;
}

function ownerUrl(): URL | null {
  const address = process.env.LMS_FRONT_PAGE_LINK?.trim() ?? '';
  const url = URL.canParse(address) ? new URL(address) : null;
  return url?.protocol === 'https:' ? url : null;
}

export function siteBrand(): SiteBrand {
  const name = process.env.LMS_NAME?.trim() || PRODUCT_NAME;
  const [hostedPrice, hostedNote] = (process.env.LMS_HOSTED_PRICE ?? '').split('|');
  return {
    name: /\blms$/i.test(name) ? name : `${name} LMS`,
    logoOnLight: picture('LMS_LOGO_ON_LIGHT'),
    logoOnDark: picture('LMS_LOGO'),
    mark: picture('LMS_FRONT_PAGE_MARK'),
    icon: installIcon() ?? DEFAULT_ICON,
    ownerUrl: ownerUrl(),
    hostedPrice: hostedPrice?.trim() || null,
    hostedNote: hostedNote?.trim() || null,
  };
}
