import 'server-only';
import type { JSX } from 'react';
import type { BrandView } from '../_api/brand';
import { forLms } from '../_lms/page-param';
import { CompanyFontScope } from './CompanyFonts';
import { localCompanyFonts } from './private-fonts';

export function companyPictures({ logo, icon, background }: BrandView, id: string) {
  return {
    logo: logo && forLms(logo, id),
    icon: icon && forLms(icon, id),
    background: background && forLms(background, id),
  };
}

/** Only call this after resolving a signed-in admin or learner. */
export function companyFrame(company: string, page: JSX.Element) {
  return localCompanyFonts() ? (
    <CompanyFontScope key={company} company={company}>
      {page}
    </CompanyFontScope>
  ) : (
    page
  );
}
