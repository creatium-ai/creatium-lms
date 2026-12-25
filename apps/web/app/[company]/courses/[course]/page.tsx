import { redirect } from 'next/navigation';
import { coursePath } from '../../../(learner)/_ui/routes';
import { readCompany } from '../../../_api/company';
import { companyBrand } from '../../../_api/company-brand';
import { loadMe } from '../../../_api/me';
import { openLmsPath } from '../../../_lms/paths';
import { signInPage } from '../../../admin/_entry/state-screen';

export { generateMetadata } from '../../page';

interface PageProps {
  params: Promise<{ company: string; course: string }>;
}

/**
 * The course link an admin copies: whoever is signed out signs in at the company's own page. After
 * that it opens the course, in this company's LMS for an account that has several.
 */
export default async function CompanyCoursePage({ params }: PageProps) {
  const { company, course } = await params;
  const [result, who] = await Promise.all([readCompany(company), loadMe()]);
  if (who.kind === 'signed_out' && result.ok) {
    return signInPage(true, companyBrand(company, result.data));
  }
  const hasSeveral = who.kind === 'ok' && who.me.manyLms;
  // The course page itself says what is wrong, also when the company has another address by now.
  redirect(
    result.ok && hasSeveral
      ? openLmsPath({ address: company, course })
      : coursePath(encodeURIComponent(course)),
  );
}
