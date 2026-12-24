import { findOrganisationBySlug, type Database } from '@open-lms/db';

/** What an invite shows of the company it is from. */
export interface CompanyLook {
  /** Its own address on this install. */
  slug: string;
  logoUrl?: string;
  /** #rrggbb */
  color?: string;
}

export const companyAddressesOn = (): boolean => process.env.COMPANY_ADDRESSES === 'true';

/** Nothing on an install where companies have no address of their own, or for one without. */
export async function companyLookOf(
  db: Database,
  slug: string | null | undefined,
  webOrigin: string,
): Promise<CompanyLook | undefined> {
  const company = slug && companyAddressesOn() ? await findOrganisationBySlug(db, slug) : undefined;
  if (!slug || !company) {
    return undefined;
  }
  const { logo, look } = company;
  // The web app shows both to anyone who opens the company's address, so a mail may too.
  const logoUrl = logo && `${webOrigin}/learner-api/companies/${slug}/logo?v=${logo.version}`;
  return {
    slug,
    ...(logoUrl ? { logoUrl } : {}),
    ...(look ? { color: look.mainColor } : {}),
  };
}
