import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { learnerNotFoundPage } from '../../../(learner)/_guard/learner-page';
import { coursePath } from '../../../(learner)/_ui/routes';
import LearnerLayout from '../../../(learner)/layout';
import { companyAddresses, readCompany } from '../../../_api/company';
import { companyBrand } from '../../../_api/company-brand';
import { loadMe } from '../../../_api/me';
import { isAnotherOfMine } from '../../../_lms/address';
import { openLmsPath } from '../../../_lms/paths';
import { signInPage } from '../../../admin/_entry/state-screen';

export { generateMetadata } from '../../page';

const MissingPage = learnerNotFoundPage();

interface PageProps {
  params: Promise<{ company: string; courseId: string }>;
}

/**
 * The link to a course that an admin copies. Its address says whose sign-in to show to someone
 * who is signed out. Everybody else goes on to the course itself, which has its own checks.
 */
export default async function CompanyCoursePage({ params }: PageProps): Promise<ReactNode> {
  if (!companyAddresses()) {
    return LearnerLayout({ children: await MissingPage({}) });
  }
  const { company, courseId } = await params;
  const [found, who] = await Promise.all([readCompany(company), loadMe()]);
  if (who.kind === 'signed_out' && found.ok) {
    return signInPage(true, companyBrand(company, found.data));
  }
  if (who.kind === 'ok' && (await isAnotherOfMine(who.me, company))) {
    redirect(openLmsPath({ address: company, course: courseId }));
  }
  redirect(coursePath(encodeURIComponent(courseId)));
}
