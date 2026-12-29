import { redirect } from 'next/navigation';
import { LEARNER_HOME } from '../../(learner)/_ui/routes';
import { companyAddresses } from '../../_api/company';
import { loadMe } from '../../_api/me';
import { isAnotherOfMine } from '../../_lms/address';
import { toOwnAddress } from '../own-address';

interface PageProps {
  params: Promise<{ company: string }>;
}

/**
 * The learner pages have no company in their address, but people put one there. Someone who is
 * signed in gets their learner pages, admins too. The company's own address does the rest.
 */
export default async function CompanyLearnerPage({ params }: PageProps): Promise<never> {
  const { company } = await params;
  const who = companyAddresses() ? await loadMe() : null;
  if (who?.kind === 'ok' && !(await isAnotherOfMine(who.me, company))) {
    redirect(LEARNER_HOME);
  }
  return toOwnAddress(company);
}
