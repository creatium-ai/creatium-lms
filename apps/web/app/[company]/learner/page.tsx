import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { LEARNER_HOME } from '../../(learner)/_ui/routes';
import { companyAddresses } from '../../_api/company';
import { loadMe } from '../../_api/me';
import { findAnotherOfMine } from '../../_lms/address';
import { openLmsPath } from '../../_lms/paths';
import { CompanyMessage } from '../message';
import { ownAddress, toOwnAddress } from '../own-address';
import CompanyPage from '../page';

export { generateMetadata } from '../page';

interface PageProps {
  params: Promise<{ company: string }>;
}

/**
 * The learner pages have no company in their address, but people put one there. Someone who is
 * signed in gets their learner pages, admins too, in that company when it is another of theirs.
 * Someone who is signed out signs in right here, so sign-in leads back to this address and not to
 * the admin area. The company's own address does the rest.
 */
export default async function CompanyLearnerPage({ params }: PageProps): Promise<ReactNode> {
  const { company } = await params;
  const who = companyAddresses() ? await loadMe() : null;
  if (who?.kind === 'signed_out' && ownAddress(company) === company) {
    return CompanyPage({ params });
  }
  if (who?.kind !== 'ok') {
    return toOwnAddress(company);
  }
  const isAnother = await findAnotherOfMine(who.me, company);
  if (isAnother === null) {
    // The courses of the LMS that is open may be those of another company than the one asked for.
    return <CompanyMessage kind="unreachable" />;
  }
  redirect(isAnother ? openLmsPath({ address: company, to: LEARNER_HOME }) : LEARNER_HOME);
}
