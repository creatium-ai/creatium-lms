import { findBrandPicture, findOrganisationBySlug, type Database } from '@open-lms/db';
import { type MailLogo } from '../mail/logo.js';
import { measured } from '../website-brand/picture-size.js';

/** What an invite shows of the company it is from. */
export interface CompanyLook {
  /** Its own address on this install. */
  slug: string;
  logo?: MailLogo;
  /** #rrggbb */
  color?: string;
}

export const companyAddressesOn = (): boolean => process.env.COMPANY_ADDRESSES === 'true';

// The web app shows it to anyone who opens the company's address, so a mail may too.
async function logoOf(db: Database, id: string, address: string): Promise<MailLogo | undefined> {
  const picture = await findBrandPicture(db, id, 'logo');
  if (!picture) {
    return undefined;
  }
  const { width, height } = measured(picture.bytes) ?? {};
  return { url: `${address}?v=${picture.version}`, width, height };
}

/** Nothing on an install where companies have no address of their own, or for one without. */
export async function companyLookOf(
  db: Database,
  slug: string | null | undefined,
  webOrigin: string | undefined,
): Promise<CompanyLook | undefined> {
  const company = slug && companyAddressesOn() ? await findOrganisationBySlug(db, slug) : undefined;
  if (!slug || !company) {
    return undefined;
  }
  const { id, look } = company;
  const address = `${webOrigin}/learner-api/companies/${slug}/mail-logo`;
  const logo = webOrigin && company.logo && (await logoOf(db, id, address));
  return {
    slug,
    ...(logo ? { logo } : {}),
    ...(look ? { color: look.mainColor } : {}),
  };
}
