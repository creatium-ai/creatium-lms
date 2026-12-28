import 'server-only';
import type { JSX } from 'react';
import { CompanyFontScope } from './CompanyFonts';
import { localCompanyFonts } from './private-fonts';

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
