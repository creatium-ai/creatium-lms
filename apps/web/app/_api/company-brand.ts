import 'server-only';
import type { CompanySignIn } from '@open-lms/contracts';
import type { EntryBrand } from '../admin/_entry/BrandName';

/** A company's name, logo, colors and photo, as the pages in front of its sign-in show them. */
export function companyBrand(
  company: string,
  { name, logo, look, signIn }: CompanySignIn,
): EntryBrand {
  const base = `/learner-api/companies/${company}`;
  return {
    name,
    picture: logo && `${base}/logo?v=${logo.version}`,
    look,
    photo: signIn && `${base}/sign-in?v=${signIn.version}`,
    showName: true,
  };
}
